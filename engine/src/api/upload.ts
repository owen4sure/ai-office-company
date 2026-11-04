import type { IncomingMessage } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { appendEvent } from '../bus/events.js';
import { addMessage } from '../bus/messages.js';
import { transition } from '../core/stateMachine.js';
import { nowIso } from '../core/types.js';
import { isOfficeFile, tryConvertOfficeCompanion } from '../runtime/officeToText.js';

/**
 * Boss drag-and-drop uploads (raw body, no multipart):
 *   POST /upload?scope=project&id=<projectId>&name=a.pdf → <workdir>/_inbox/a.pdf
 *   POST /upload?scope=role&id=coder&name=a.pdf → ~/.ai-office/inbox/coder/a.pdf
 *     + auto task: the employee reads it and replies to the boss via DM.
 */
const MAX_BYTES = 25 * 1024 * 1024;

export async function handleUpload(
  db: DatabaseSync,
  req: IncomingMessage,
  url: URL,
  sendJson: (s: number, p: unknown) => void,
): Promise<void> {
  const scope = url.searchParams.get('scope');
  const id = url.searchParams.get('id') ?? '';
  const rawName = url.searchParams.get('name') ?? '';
  const filename = basename(rawName).replace(/[^\w.一-鿿-]+/g, '_').slice(0, 120);
  if (!filename || !['project', 'role'].includes(scope ?? '')) {
    sendJson(400, { ok: false, error: 'scope(project|role), id, name are required' });
    return;
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BYTES) {
      sendJson(413, { ok: false, error: 'file too large (max 25MB)' });
      return;
    }
    chunks.push(chunk as Buffer);
  }
  const body = Buffer.concat(chunks);
  if (body.length === 0) {
    sendJson(400, { ok: false, error: 'empty body' });
    return;
  }

  if (scope === 'project') {
    const project = db.prepare('SELECT id, name, workdir FROM projects WHERE id = ?').get(id) as
      | { id: string; name: string; workdir: string | null }
      | undefined;
    if (!project?.workdir) {
      sendJson(404, { ok: false, error: 'project not found or has no workdir' });
      return;
    }
    const dir = join(project.workdir, '_inbox');
    mkdirSync(dir, { recursive: true });
    const path = join(dir, filename);
    writeFileSync(path, body);
    db.prepare(
      `INSERT INTO artifacts (id, project_id, kind, path, created_at) VALUES (?, ?, 'upload', ?, ?)`,
    ).run(randomUUID(), project.id, path, nowIso());
    appendEvent(db, {
      type: 'file_uploaded',
      projectId: project.id,
      payload: { filename, bytes: body.length, path },
    });
    if (isOfficeFile(filename)) await tryConvertOfficeCompanion(path, filename);
    sendJson(201, { ok: true, path });
    return;
  }

  // scope === 'role'
  const agent = db.prepare('SELECT role FROM agents WHERE role = ?').get(id);
  if (!agent) {
    sendJson(404, { ok: false, error: `no such employee: ${id}` });
    return;
  }
  const dir = join(homedir(), '.ai-office', 'inbox', id);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, filename);
  writeFileSync(path, body);
  appendEvent(db, { type: 'file_uploaded', agentRole: id, payload: { filename, bytes: body.length, path } });
  addMessage(db, { channel: 'dm', fromRole: 'boss', toRole: id, content: `📎 傳送了檔案:${filename}` });

  const converted = isOfficeFile(filename) ? await tryConvertOfficeCompanion(path, filename) : null;

  const taskId = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO tasks (id, title, description, assignee_role, priority, status, max_retries, payload_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, 'draft', 1, ?, ?, ?)`,
  ).run(
    taskId,
    `老闆傳來檔案:${filename}`,
    converted
      ? `老闆丟給你一個檔案(Excel/Word/PowerPoint),原始檔:${path}\n已自動轉成可讀的純文字版本:${converted}(讀這份就好)\n讀完後直接回覆重點與你的看法(這就是交付物)。`
      : `老闆丟給你一個檔案,路徑:${path}\n讀完後直接回覆重點與你的看法(這就是交付物)。`,
    id,
    JSON.stringify({ kind: 'dm', skipQa: true, maxTurns: 10 }),
    ts,
    ts,
  );
  transition(db, taskId, 'planned', { reason: 'file upload' });
  transition(db, taskId, 'queued', { reason: 'file upload' });
  sendJson(201, { ok: true, path, taskId });
}
