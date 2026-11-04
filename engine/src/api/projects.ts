import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { insertPlan, type ProjectPlan } from '../runtime/plannerRunner.js';
import { setProjectStatus, getProject } from '../scheduler/projectFlow.js';
import { nowIso, type Decision, type Pipeline, type TrustLevel } from '../core/types.js';
import { appendEvent } from '../bus/events.js';

/** Project + decision endpoints. Kept out of server.ts for file-size sanity. */

interface CreateProjectBody {
  readonly name?: string;
  readonly goal?: string;
  readonly pipeline?: Pipeline;
  readonly priority?: number;
  readonly trustLevel?: TrustLevel;
  readonly workdir?: string;
  /** Direct plan (tests / power use): skips the PM planning session. */
  readonly plan?: ProjectPlan;
}

export function createProject(
  db: DatabaseSync,
  body: CreateProjectBody | null,
  sendJson: (status: number, payload: unknown) => void,
): void {
  const name = body?.name?.trim();
  const goal = body?.goal?.trim();
  if (!name || !goal) {
    sendJson(400, { ok: false, error: 'name and goal are required' });
    return;
  }
  const trustLevel = body?.trustLevel ?? 'L1';
  if (!['L0', 'L1', 'L2'].includes(trustLevel)) {
    sendJson(400, { ok: false, error: 'trustLevel must be L0/L1/L2' });
    return;
  }
  const priority = body?.priority ?? 2;
  if (!Number.isInteger(priority) || priority < 0 || priority > 9) {
    sendJson(400, { ok: false, error: 'priority must be an integer 0-9' });
    return;
  }

  const id = randomUUID();
  const slug = name.toLowerCase().replace(/[^a-z0-9一-鿿]+/g, '-').slice(0, 40) || id.slice(0, 8);
  const workdir = body?.workdir ?? join(homedir(), '.ai-office', 'projects', `${slug}-${id.slice(0, 8)}`);
  const ts = nowIso();

  // New projects start in a requirements interview (unless a plan is supplied
  // directly, below). The PM questions the boss until a sign-off-ready spec.
  db.prepare(
    `INSERT INTO projects (id, name, goal, pipeline, priority, trust_level, status, workdir, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'interviewing', ?, ?, ?)`,
  ).run(id, name, goal, body?.pipeline ?? 'P3', priority, trustLevel, workdir, ts, ts);
  appendEvent(db, { type: 'project_created', projectId: id, payload: { name, trustLevel, priority } });

  const project = getProject(db, id);
  if (body?.plan && project) {
    insertPlan(db, project, body.plan);
    if (trustLevel === 'L0') {
      db.prepare(
        `INSERT INTO decisions (id, ts, kind, title, body, status, project_id)
         VALUES (?, ?, 'plan_approval', ?, ?, 'pending', ?)`,
      ).run(randomUUID(), ts, `【${name}】計畫待簽核`, body.plan.prd.slice(0, 1500), id);
      setProjectStatus(db, id, 'awaiting_plan_approval', 'L0:計畫待簽核(直接提供的計畫)');
    } else {
      setProjectStatus(db, id, 'active', '直接提供計畫,開工');
    }
  }
  sendJson(201, { ok: true, project: getProject(db, id) });
}

/** POST /projects/:id/answer — the boss answers the PM's requirements
 *  questions; the project re-enters interviewing so the PM continues. */
export function answerQuestions(
  db: DatabaseSync,
  projectId: string,
  body: { answers?: unknown } | null,
  sendJson: (s: number, p: unknown) => void,
): void {
  const project = getProject(db, projectId);
  if (!project) {
    sendJson(404, { ok: false, error: 'project not found' });
    return;
  }
  if (project.status !== 'awaiting_answers') {
    sendJson(409, { ok: false, error: '這個專案目前沒有待回答的問題' });
    return;
  }
  const answers = body?.answers;
  if (!Array.isArray(answers) || answers.some((a) => typeof a !== 'string')) {
    sendJson(400, { ok: false, error: 'answers must be an array of strings' });
    return;
  }

  let rounds: Array<{ questions: string[]; answers: string[] | null }> = [];
  try {
    rounds = JSON.parse(project.interview_json) as typeof rounds;
  } catch {
    rounds = [];
  }
  const last = rounds[rounds.length - 1];
  if (!last || last.answers !== null) {
    sendJson(409, { ok: false, error: 'no open question round' });
    return;
  }
  last.answers = last.questions.map((_q, i) => String((answers as string[])[i] ?? '').trim());

  db.prepare('UPDATE projects SET interview_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(rounds),
    nowIso(),
    projectId,
  );
  // Close the open questions decision from the inbox.
  db.prepare(
    "UPDATE decisions SET status = 'approved', decided_at = ?, decision = 'answered' WHERE project_id = ? AND kind = 'requirements_questions' AND status = 'pending'",
  ).run(nowIso(), projectId);
  setProjectStatus(db, projectId, 'interviewing', '老闆回答需求問題');
  appendEvent(db, { type: 'requirements_answered', projectId, payload: { count: last.answers.length } });
  sendJson(200, { ok: true, project: getProject(db, projectId) });
}

export function listProjects(db: DatabaseSync, sendJson: (s: number, p: unknown) => void): void {
  const projects = db.prepare('SELECT * FROM projects ORDER BY priority, created_at DESC LIMIT 100').all();
  sendJson(200, { ok: true, projects });
}

export function projectDetail(
  db: DatabaseSync,
  id: string,
  sendJson: (s: number, p: unknown) => void,
): void {
  const project = getProject(db, id);
  if (!project) {
    sendJson(404, { ok: false, error: 'project not found' });
    return;
  }
  const milestones = db
    .prepare('SELECT * FROM milestones WHERE project_id = ? ORDER BY position')
    .all(id);
  const tasks = db
    .prepare('SELECT * FROM tasks WHERE project_id = ? ORDER BY position')
    .all(id);
  sendJson(200, { ok: true, project, milestones, tasks });
}

export function listDecisions(db: DatabaseSync, sendJson: (s: number, p: unknown) => void): void {
  const decisions = db
    .prepare("SELECT * FROM decisions WHERE status = 'pending' ORDER BY ts")
    .all();
  sendJson(200, { ok: true, decisions });
}

export function resolveDecision(
  db: DatabaseSync,
  decisionId: string,
  body: { approve?: boolean; note?: string } | null,
  sendJson: (s: number, p: unknown) => void,
): void {
  const decision = db.prepare('SELECT * FROM decisions WHERE id = ?').get(decisionId) as
    | Decision
    | undefined;
  if (!decision) {
    sendJson(404, { ok: false, error: 'decision not found' });
    return;
  }
  if (decision.status !== 'pending') {
    sendJson(409, { ok: false, error: `decision already ${decision.status}` });
    return;
  }
  const approve = body?.approve === true;
  db.prepare('UPDATE decisions SET status = ?, decided_at = ?, decision = ? WHERE id = ?').run(
    approve ? 'approved' : 'rejected',
    nowIso(),
    body?.note ?? (approve ? 'approved' : 'rejected'),
    decisionId,
  );
  appendEvent(db, {
    type: 'decision_resolved',
    projectId: decision.project_id,
    taskId: decision.task_id,
    payload: { kind: decision.kind, approve, note: body?.note ?? null },
  });

  if (decision.project_id) {
    applyProjectDecision(db, decision, approve, body?.note ?? '');
  }
  sendJson(200, { ok: true });
}

/** Boss controls: pause / resume / cancel / reprioritise a project. */
export function controlProject(
  db: DatabaseSync,
  projectId: string,
  body: { action?: string; priority?: number } | null,
  sendJson: (s: number, p: unknown) => void,
): void {
  const project = getProject(db, projectId);
  if (!project) {
    sendJson(404, { ok: false, error: 'project not found' });
    return;
  }
  const action = body?.action;
  if (typeof body?.priority === 'number' && Number.isInteger(body.priority)) {
    db.prepare('UPDATE projects SET priority = ?, updated_at = ? WHERE id = ?').run(
      Math.min(Math.max(body.priority, 0), 9),
      nowIso(),
      projectId,
    );
    appendEvent(db, { type: 'project_priority_changed', projectId, payload: { priority: body.priority } });
  }
  if (action === 'pause' && project.status === 'active') {
    setProjectStatus(db, projectId, 'blocked', '老闆暫停');
  } else if (action === 'resume' && project.status === 'blocked') {
    // awaiting_* states must go through the decision inbox, not resume.
    setProjectStatus(db, projectId, 'active', '老闆恢復');
  } else if (action === 'cancel' && project.status !== 'done') {
    setProjectStatus(db, projectId, 'cancelled', '老闆取消');
  }
  sendJson(200, { ok: true, project: getProject(db, projectId) });
}

function applyProjectDecision(db: DatabaseSync, decision: Decision, approve: boolean, note: string): void {
  if (!decision.project_id) return;
  const kind = decision.kind;
  if (kind === 'plan_approval' || kind === 'milestone_approval') {
    setProjectStatus(
      db,
      decision.project_id,
      approve ? 'active' : 'blocked',
      approve ? `老闆核准(${kind})` : `老闆駁回(${kind}):${note}`,
    );
  } else if (kind === 'spec_approval') {
    if (approve) {
      // Signed off → the PM now plans FROM the approved spec.
      setProjectStatus(db, decision.project_id, 'planning', '老闆簽核規格,進入規劃');
    } else {
      // Rejected → back to interviewing, with the boss's notes as feedback the
      // PM must address in the revised spec.
      const project = getProject(db, decision.project_id);
      if (project) {
        let rounds: Array<{ questions: string[]; answers: string[] | null }> = [];
        try {
          rounds = JSON.parse(project.interview_json) as typeof rounds;
        } catch {
          rounds = [];
        }
        rounds.push({
          questions: ['(老闆對上一版規格的修改意見,請據此修訂規格)'],
          answers: [note || '請再想清楚'],
        });
        db.prepare('UPDATE projects SET interview_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(rounds),
          nowIso(),
          decision.project_id,
        );
      }
      setProjectStatus(db, decision.project_id, 'interviewing', `老闆駁回規格:${note}`);
    }
  }
}
