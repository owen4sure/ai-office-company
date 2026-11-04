import type { DatabaseSync } from 'node:sqlite';
import { listTaskMessages, addMessage } from '../bus/messages.js';
import { listEvents } from '../bus/events.js';
import { getTask, transition, canTransition } from '../core/stateMachine.js';
import { TASK_STATUSES, type TaskStatus } from '../core/types.js';

/**
 * The collaboration board (Plane-inspired): a work item is a task, and its
 * discussion thread is the boss's comments + the employee's own words + QA
 * verdicts, woven into one chronological conversation. Boss and employee
 * collaborate on the same card instead of the boss only seeing a final result.
 */
export interface ThreadItem {
  readonly ts: string;
  readonly author: string; // 'boss' | employee role | 'system'
  readonly kind: 'comment' | 'ask' | 'said' | 'qa' | 'status' | 'delivery' | 'error';
  readonly text: string;
}

function jsonField(payloadJson: string, key: string): string | undefined {
  try {
    const v = (JSON.parse(payloadJson) as Record<string, unknown>)[key];
    return v == null ? undefined : String(v);
  } catch {
    return undefined;
  }
}

/** Assemble the work item's discussion thread from messages + curated events. */
export function buildTaskThread(db: DatabaseSync, taskId: string): ThreadItem[] {
  const items: ThreadItem[] = [];

  for (const m of listTaskMessages(db, taskId)) {
    items.push({
      ts: m.ts,
      author: m.from_role,
      kind: m.channel === 'ask' ? 'ask' : 'comment',
      text: m.content,
    });
  }

  // Events are returned newest-first; we sort everything at the end anyway.
  for (const e of listEvents(db, { taskId, limit: 300 })) {
    if (e.type === 'agent_said') {
      const text = jsonField(e.payload_json, 'text');
      if (text) items.push({ ts: e.ts, author: e.agent_role ?? '?', kind: 'said', text });
    } else if (e.type === 'qa_verdict') {
      const verdict = jsonField(e.payload_json, 'verdict');
      const reason = jsonField(e.payload_json, 'reason') ?? '';
      items.push({
        ts: e.ts,
        author: 'qa',
        kind: 'qa',
        text: `QA 裁決:${verdict === 'pass' ? '通過 ✅' : '退件 ✕'}${reason ? ` — ${reason}` : ''}`,
      });
    } else if (e.type === 'arbitration_verdict') {
      const decision = jsonField(e.payload_json, 'decision') ?? '';
      items.push({ ts: e.ts, author: 'architect', kind: 'qa', text: `架構師仲裁:${decision}` });
    } else if (e.type === 'run_error') {
      const err = jsonField(e.payload_json, 'error') ?? '';
      items.push({ ts: e.ts, author: e.agent_role ?? 'system', kind: 'error', text: `執行錯誤:${err}` });
    } else if (e.type === 'tool_blocked') {
      const reason = jsonField(e.payload_json, 'reason') ?? '';
      items.push({ ts: e.ts, author: 'system', kind: 'error', text: `🚫 安全閘擋下:${reason}` });
    } else if (e.type === 'task_status_changed') {
      const to = jsonField(e.payload_json, 'to');
      if (to === 'blocked' || to === 'done' || to === 'dead_letter') {
        const label = to === 'done' ? '完成 ✅' : to === 'blocked' ? '暫停等待' : '擱置';
        items.push({ ts: e.ts, author: 'system', kind: 'status', text: `狀態 → ${label}` });
      }
    }
  }

  const task = getTask(db, taskId);
  if (task?.result_summary && (task.status === 'review' || task.status === 'done')) {
    items.push({ ts: task.updated_at, author: task.assignee_role ?? 'system', kind: 'delivery', text: task.result_summary });
  }

  items.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
  return items;
}

/** GET /tasks/:id/thread */
export function getTaskThread(
  db: DatabaseSync,
  taskId: string,
  sendJson: (status: number, payload: unknown) => void,
): void {
  const task = getTask(db, taskId);
  if (!task) {
    sendJson(404, { ok: false, error: 'task not found' });
    return;
  }
  sendJson(200, { ok: true, task, thread: buildTaskThread(db, taskId) });
}

/** POST /tasks/:id/comment — the boss adds a comment to the work item.
 *  Phase 2 will use a boss reply to wake an item that is waiting on input. */
export function commentOnTask(
  db: DatabaseSync,
  taskId: string,
  body: { content?: string } | null,
  sendJson: (status: number, payload: unknown) => void,
): void {
  const content = body?.content?.trim();
  if (!content) {
    sendJson(400, { ok: false, error: 'content is required' });
    return;
  }
  if (content.length > 4000) {
    sendJson(400, { ok: false, error: 'comment too long (max 4000)' });
    return;
  }
  const task = getTask(db, taskId);
  if (!task) {
    sendJson(404, { ok: false, error: 'task not found' });
    return;
  }
  const message = addMessage(db, {
    channel: 'comment',
    fromRole: 'boss',
    toRole: task.assignee_role,
    taskId,
    content,
  });

  // If the worker paused to ask the boss, this reply wakes it: back to the
  // queue, and its next run reads the whole thread (question + this answer).
  let resumed = false;
  if (task.status === 'blocked' && task.wake_condition === 'boss_reply') {
    transition(db, taskId, 'queued', { reason: 'boss replied' });
    resumed = true;
  }
  sendJson(201, { ok: true, message, resumed });
}

/** Which human-driven target statuses are legal for a card right now — used to
 *  light up droppable columns on the board and to gate POST /tasks/:id/status. */
export function humanTargets(status: TaskStatus): TaskStatus[] {
  // Only the moves a boss should be able to make by hand. Machine-driven
  // transitions (queued→running→review) are never offered as manual drops.
  const allowed: TaskStatus[] = ['done', 'queued', 'cancelled', 'review'];
  return allowed.filter((to) => canTransition(status, to));
}

/** POST /tasks/:id/status { to } — a boss-driven legal transition (drag/drop
 *  or an action button). Rejects anything the state machine forbids. */
export function setTaskStatus(
  db: DatabaseSync,
  taskId: string,
  body: { to?: string } | null,
  sendJson: (status: number, payload: unknown) => void,
): void {
  const to = body?.to;
  if (!to || !TASK_STATUSES.includes(to as TaskStatus)) {
    sendJson(400, { ok: false, error: 'valid target status required' });
    return;
  }
  const task = getTask(db, taskId);
  if (!task) {
    sendJson(404, { ok: false, error: 'task not found' });
    return;
  }
  if (!humanTargets(task.status).includes(to as TaskStatus)) {
    sendJson(409, { ok: false, error: `這張卡目前不能手動移到「${to}」` });
    return;
  }
  const updated = transition(db, taskId, to as TaskStatus, { reason: 'boss board action' });
  sendJson(200, { ok: true, task: updated });
}
