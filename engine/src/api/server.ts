import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { listEvents } from '../bus/events.js';
import { addMessage, listDmWith } from '../bus/messages.js';
import {
  createProject,
  listProjects,
  projectDetail,
  listDecisions,
  resolveDecision,
  controlProject,
  answerQuestions,
} from './projects.js';
import { buildOverview } from './overview.js';
import { buildStats, listMemories } from './stats.js';
import { handleUpload } from './upload.js';
import { getTaskThread, commentOnTask, setTaskStatus } from './board.js';
import { getTask, transition } from '../core/stateMachine.js';
import { nowIso, type Task } from '../core/types.js';
import { ENGINE_VERSION } from '../config.js';

/**
 * Minimal JSON API for Phase 0 (dashboard lands in Phase 4).
 * Handlers are synchronous-fast: node:sqlite is sync, so every query here must
 * stay small — no long loops (see CLAUDE.md rule 15).
 */
const startedAt = Date.now();

interface CreateTaskBody {
  readonly title?: string;
  readonly description?: string;
  readonly priority?: number;
  readonly payload?: Record<string, unknown>;
  readonly maxRetries?: number;
  readonly assigneeRole?: string;
  readonly acceptance?: string;
}

export function startApi(db: DatabaseSync, port: number, secret: string | null = null): Server {
  if (!secret) {
    console.warn(
      '[api] AI_OFFICE_SECRET not set — API is UNAUTHENTICATED. Set it before exposing the dashboard beyond this machine (e.g. via a tunnel).',
    );
  }
  const server = createServer((req, res) => {
    handle(db, req, res, secret).catch((err) => {
      console.error('[api] handler error:', err);
      sendJson(res, 500, { ok: false, error: String(err instanceof Error ? err.message : err) });
    });
  });
  // Die loudly on EADDRINUSE etc. — a silently dead API while an orphan
  // process answers the port is the worst failure mode (learned the hard way).
  server.on('error', (err) => {
    console.error(`[api] fatal server error on port ${port}:`, err.message);
    process.exit(1);
  });
  // Bind to loopback only: the engine is reached by the Next.js proxy and by
  // local curl, never directly from the network. Not exposed by a 3000 tunnel.
  server.listen(port, '127.0.0.1');
  return server;
}

/** Constant-time secret check. Accepts the token via Authorization: Bearer,
 *  the x-ai-office-secret header, or the ai_office_token cookie (the latter is
 *  what the browser dashboard forwards through the Next.js /engine proxy). */
function isAuthorized(req: IncomingMessage, secret: string): boolean {
  const auth = req.headers['authorization'];
  const bearer = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : null;
  const headerSecret = req.headers['x-ai-office-secret'];
  const cookieHeader = req.headers['cookie'];
  const cookieSecret = typeof cookieHeader === 'string'
    ? /(?:^|;\s*)ai_office_token=([^;]+)/.exec(cookieHeader)?.[1]
    : undefined;
  const candidate = bearer
    ?? (typeof headerSecret === 'string' ? headerSecret : undefined)
    ?? (cookieSecret ? decodeURIComponent(cookieSecret) : undefined);
  if (!candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  secret: string | null,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = `${req.method} ${url.pathname}`;

  // Health is unauthenticated (used by launchd/liveness checks); everything
  // else requires the shared secret when one is configured.
  if (secret && url.pathname !== '/health' && !isAuthorized(req, secret)) {
    return sendJson(res, 401, { ok: false, error: 'unauthorized' });
  }

  if (route === 'GET /health') return health(db, res);
  if (route === 'GET /tasks') return listTasks(db, url, res);
  if (route === 'POST /tasks') return createTask(db, req, res);
  if (route === 'GET /events') return getEvents(db, url, res);
  if (route === 'POST /dm') return sendDm(db, req, res);
  if (route === 'GET /dm') return getDm(db, url, res);

  const json = (status: number, payload: unknown) => sendJson(res, status, payload);
  if (route === 'GET /overview') return json(200, buildOverview(db));
  if (route === 'GET /stats') return json(200, buildStats(db));
  if (route === 'GET /memories') return listMemories(db, url.searchParams.get('owner'), json);
  if (route === 'POST /upload') return handleUpload(db, req, url, json);
  if (route === 'POST /projects') return createProject(db, (await readJson(req)) as never, json);
  if (route === 'GET /projects') return listProjects(db, json);
  if (route === 'GET /decisions') return listDecisions(db, json);

  const controlMatch = url.pathname.match(/^\/projects\/([A-Za-z0-9-]+)\/control$/);
  if (controlMatch?.[1] && req.method === 'POST') {
    return controlProject(db, controlMatch[1], (await readJson(req)) as never, json);
  }

  const answerMatch = url.pathname.match(/^\/projects\/([A-Za-z0-9-]+)\/answer$/);
  if (answerMatch?.[1] && req.method === 'POST') {
    return answerQuestions(db, answerMatch[1], (await readJson(req)) as never, json);
  }

  const projectMatch = url.pathname.match(/^\/projects\/([A-Za-z0-9-]+)$/);
  if (projectMatch?.[1] && req.method === 'GET') return projectDetail(db, projectMatch[1], json);

  const decisionMatch = url.pathname.match(/^\/decisions\/([A-Za-z0-9-]+)$/);
  if (decisionMatch?.[1] && req.method === 'POST') {
    return resolveDecision(db, decisionMatch[1], (await readJson(req)) as never, json);
  }

  const renameMatch = url.pathname.match(/^\/agents\/([A-Za-z0-9_-]+)\/rename$/);
  if (renameMatch?.[1] && req.method === 'POST') {
    return renameAgent(db, renameMatch[1], (await readJson(req)) as never, res);
  }

  const requeueMatch = url.pathname.match(/^\/tasks\/([A-Za-z0-9-]+)\/requeue$/);
  if (requeueMatch?.[1] && req.method === 'POST') return requeueTask(db, requeueMatch[1], res);

  const threadMatch = url.pathname.match(/^\/tasks\/([A-Za-z0-9-]+)\/thread$/);
  if (threadMatch?.[1] && req.method === 'GET') return getTaskThread(db, threadMatch[1], json);

  const commentMatch = url.pathname.match(/^\/tasks\/([A-Za-z0-9-]+)\/comment$/);
  if (commentMatch?.[1] && req.method === 'POST') {
    return commentOnTask(db, commentMatch[1], (await readJson(req)) as never, json);
  }

  const statusMatch = url.pathname.match(/^\/tasks\/([A-Za-z0-9-]+)\/status$/);
  if (statusMatch?.[1] && req.method === 'POST') {
    return setTaskStatus(db, statusMatch[1], (await readJson(req)) as never, json);
  }

  const taskDetail = url.pathname.match(/^\/tasks\/([A-Za-z0-9-]+)$/);
  if (taskDetail?.[1] && req.method === 'GET') return taskById(db, taskDetail[1], res);

  const taskCancel = url.pathname.match(/^\/tasks\/([A-Za-z0-9-]+)\/cancel$/);
  if (taskCancel?.[1] && req.method === 'POST') return cancelTask(db, taskCancel[1], res);

  sendJson(res, 404, { ok: false, error: `No route: ${route}` });
}

function health(db: DatabaseSync, res: ServerResponse): void {
  const counts = db
    .prepare('SELECT status, COUNT(*) AS n FROM tasks GROUP BY status')
    .all() as Array<{ status: string; n: number }>;
  sendJson(res, 200, {
    ok: true,
    version: ENGINE_VERSION,
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    tasksByStatus: Object.fromEntries(counts.map((c) => [c.status, c.n])),
  });
}

function listTasks(db: DatabaseSync, url: URL, res: ServerResponse): void {
  const status = url.searchParams.get('status');
  // Enriched read-only view for the dashboard: per-task cost + wallclock from
  // runs, plus project name. Bounded subqueries over indexed runs(task_id).
  const base = `
    SELECT t.*, p.name AS project_name,
      (SELECT COALESCE(SUM(r.cost_usd), 0) FROM runs r WHERE r.task_id = t.id) AS cost_usd,
      (SELECT COALESCE(SUM(
         (julianday(COALESCE(r.ended_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'))) - julianday(r.started_at)) * 86400
       ), 0) FROM runs r WHERE r.task_id = t.id) AS duration_sec
    FROM tasks t LEFT JOIN projects p ON p.id = t.project_id`;
  const rows = status
    ? db.prepare(`${base} WHERE t.status = ? ORDER BY t.updated_at DESC LIMIT 200`).all(status)
    : db.prepare(`${base} ORDER BY t.updated_at DESC LIMIT 200`).all();
  sendJson(res, 200, { ok: true, tasks: rows });
}

async function createTask(db: DatabaseSync, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = (await readJson(req)) as CreateTaskBody | null;
  const title = body?.title?.trim();
  if (!title) {
    sendJson(res, 400, { ok: false, error: 'title is required' });
    return;
  }
  const priority = body?.priority ?? 2;
  if (!Number.isInteger(priority) || priority < 0 || priority > 9) {
    sendJson(res, 400, { ok: false, error: 'priority must be an integer 0-9' });
    return;
  }

  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO tasks (id, title, description, assignee_role, acceptance, priority, status, max_retries, payload_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
  ).run(
    id,
    title,
    body?.description ?? '',
    body?.assigneeRole ?? null,
    body?.acceptance ?? '',
    priority,
    body?.maxRetries ?? 3,
    JSON.stringify(body?.payload ?? {}),
    ts,
    ts,
  );
  // Walk the legal path so every step is on the event stream.
  transition(db, id, 'planned', { reason: 'api create' });
  const task = transition(db, id, 'queued', { reason: 'api create' });
  sendJson(res, 201, { ok: true, task });
}

function taskById(db: DatabaseSync, id: string, res: ServerResponse): void {
  const task = getTask(db, id);
  if (!task) {
    sendJson(res, 404, { ok: false, error: 'task not found' });
    return;
  }
  const runs = db.prepare('SELECT * FROM runs WHERE task_id = ? ORDER BY started_at').all(id);
  const events = listEvents(db, { taskId: id, limit: 100 });
  sendJson(res, 200, { ok: true, task, runs, events });
}

/** Boss rescues a dead-lettered task (optionally resetting QA strikes). */
function requeueTask(db: DatabaseSync, id: string, res: ServerResponse): void {
  const task = getTask(db, id);
  if (!task) {
    sendJson(res, 404, { ok: false, error: 'task not found' });
    return;
  }
  if (!['blocked', 'rejected', 'failed', 'dead_letter'].includes(task.status)) {
    sendJson(res, 409, { ok: false, error: `cannot requeue a ${task.status} task` });
    return;
  }
  db.prepare(
    'UPDATE tasks SET qa_rejections = 0, retry_count = 0, updated_at = ? WHERE id = ?',
  ).run(nowIso(), id);
  const updated = transition(db, id, 'queued', { reason: 'boss requeue' });
  sendJson(res, 200, { ok: true, task: updated });
}

function cancelTask(db: DatabaseSync, id: string, res: ServerResponse): void {
  const task = getTask(db, id);
  if (!task) {
    sendJson(res, 404, { ok: false, error: 'task not found' });
    return;
  }
  if (['done', 'cancelled'].includes(task.status)) {
    sendJson(res, 409, { ok: false, error: `task already ${task.status}` });
    return;
  }
  const updated: Task = transition(db, id, 'cancelled', { reason: 'api cancel' });
  sendJson(res, 200, { ok: true, task: updated });
}

/** Rename an employee's display name only. The role (which drives tools, model
 *  routing and task assignment) is never touched, so work is unaffected. */
function renameAgent(
  db: DatabaseSync,
  role: string,
  body: { displayName?: string } | null,
  res: ServerResponse,
): void {
  const displayName = body?.displayName?.trim();
  if (!displayName) {
    sendJson(res, 400, { ok: false, error: 'displayName is required' });
    return;
  }
  if (displayName.length > 40) {
    sendJson(res, 400, { ok: false, error: 'displayName too long (max 40)' });
    return;
  }
  const agent = db.prepare('SELECT role FROM agents WHERE role = ?').get(role);
  if (!agent) {
    sendJson(res, 404, { ok: false, error: `no such employee: ${role}` });
    return;
  }
  db.prepare('UPDATE agents SET display_name = ? WHERE role = ?').run(displayName, role);
  sendJson(res, 200, { ok: true, role, displayName });
}

function getEvents(db: DatabaseSync, url: URL, res: ServerResponse): void {
  const afterId = Number(url.searchParams.get('after') ?? 0);
  const limit = Number(url.searchParams.get('limit') ?? 100);
  sendJson(res, 200, { ok: true, events: listEvents(db, { afterId, limit }) });
}

/** Boss DMs an employee. The DM becomes a real task in that employee's queue;
 *  their reply lands back in messages when the task completes. */
async function sendDm(db: DatabaseSync, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = (await readJson(req)) as { toRole?: string; content?: string; payload?: Record<string, unknown> } | null;
  const toRole = body?.toRole?.trim();
  const content = body?.content?.trim();
  if (!toRole || !content) {
    sendJson(res, 400, { ok: false, error: 'toRole and content are required' });
    return;
  }
  const agent = db.prepare('SELECT role FROM agents WHERE role = ?').get(toRole);
  if (!agent) {
    sendJson(res, 404, { ok: false, error: `no such employee: ${toRole}` });
    return;
  }

  addMessage(db, { channel: 'dm', fromRole: 'boss', toRole, content });

  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO tasks (id, title, description, assignee_role, priority, status, max_retries, payload_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, 'draft', 1, ?, ?, ?)`,
  ).run(
    id,
    `老闆私訊 → ${toRole}`,
    content,
    toRole,
    JSON.stringify({ kind: 'dm', skipQa: true, maxTurns: 6, ...(body?.payload ?? {}) }),
    ts,
    ts,
  );
  transition(db, id, 'planned', { reason: 'dm' });
  transition(db, id, 'queued', { reason: 'dm' });
  sendJson(res, 201, { ok: true, taskId: id });
}

function getDm(db: DatabaseSync, url: URL, res: ServerResponse): void {
  const role = url.searchParams.get('role');
  if (!role) {
    sendJson(res, 400, { ok: false, error: 'role query param required' });
    return;
  }
  sendJson(res, 200, { ok: true, messages: listDmWith(db, role) });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(payload);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  if (chunks.length === 0) return null;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf-8'));
  } catch {
    return null;
  }
}
