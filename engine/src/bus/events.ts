import type { DatabaseSync } from 'node:sqlite';
import { nowIso, type OfficeEvent } from '../core/types.js';

/**
 * Append-only event stream. Every meaningful change in the office goes through
 * here; UI, audit, tracing and crash recovery are all derived from this table.
 */
export interface EventInput {
  readonly type: string;
  readonly taskId?: string | null;
  readonly runId?: string | null;
  readonly projectId?: string | null;
  readonly agentRole?: string | null;
  readonly payload?: Record<string, unknown>;
}

type Subscriber = (event: OfficeEvent) => void;
const subscribers = new Set<Subscriber>();

export function subscribe(fn: Subscriber): () => void {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

export function appendEvent(db: DatabaseSync, input: EventInput): OfficeEvent {
  const ts = nowIso();
  const payloadJson = JSON.stringify(input.payload ?? {});
  const result = db
    .prepare(
      `INSERT INTO events (ts, type, task_id, run_id, project_id, agent_role, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      ts,
      input.type,
      input.taskId ?? null,
      input.runId ?? null,
      input.projectId ?? null,
      input.agentRole ?? null,
      payloadJson,
    );

  const event: OfficeEvent = {
    id: Number(result.lastInsertRowid),
    ts,
    type: input.type,
    task_id: input.taskId ?? null,
    run_id: input.runId ?? null,
    project_id: input.projectId ?? null,
    agent_role: input.agentRole ?? null,
    payload_json: payloadJson,
  };

  for (const fn of subscribers) {
    try {
      fn(event);
    } catch (err) {
      // A broken subscriber must never break the write path.
      console.error('[events] subscriber error:', err);
    }
  }
  return event;
}

export function listEvents(
  db: DatabaseSync,
  opts: { afterId?: number; taskId?: string; limit?: number } = {},
): OfficeEvent[] {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 1000);
  if (opts.taskId) {
    return db
      .prepare('SELECT * FROM events WHERE task_id = ? ORDER BY id DESC LIMIT ?')
      .all(opts.taskId, limit) as unknown as OfficeEvent[];
  }
  const after = opts.afterId ?? 0;
  return db
    .prepare('SELECT * FROM events WHERE id > ? ORDER BY id ASC LIMIT ?')
    .all(after, limit) as unknown as OfficeEvent[];
}
