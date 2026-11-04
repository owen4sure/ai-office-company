import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { appendEvent } from './events.js';
import { nowIso } from '../core/types.js';

/**
 * Real messages between real parties (boss ↔ employee, employee ↔ employee).
 * The office UI renders these verbatim — nothing here is theater.
 */
export type MessageChannel = 'dm' | 'ask' | 'public' | 'comment';

export interface Message {
  readonly id: string;
  readonly ts: string;
  readonly channel: MessageChannel;
  readonly from_role: string;
  readonly to_role: string | null;
  readonly task_id: string | null;
  readonly content: string;
}

export interface MessageInput {
  readonly channel: MessageChannel;
  readonly fromRole: string;
  readonly toRole?: string | null;
  readonly taskId?: string | null;
  readonly content: string;
}

export function addMessage(db: DatabaseSync, input: MessageInput): Message {
  const message: Message = {
    id: randomUUID(),
    ts: nowIso(),
    channel: input.channel,
    from_role: input.fromRole,
    to_role: input.toRole ?? null,
    task_id: input.taskId ?? null,
    content: input.content,
  };
  db.prepare(
    `INSERT INTO messages (id, ts, channel, from_role, to_role, task_id, content)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    message.id,
    message.ts,
    message.channel,
    message.from_role,
    message.to_role,
    message.task_id,
    message.content,
  );
  appendEvent(db, {
    type: 'message_sent',
    taskId: message.task_id,
    agentRole: message.from_role,
    payload: { to: message.to_role, channel: message.channel, preview: message.content.slice(0, 200) },
  });
  return message;
}

/** All messages attached to one work item (comments + asks + dms on it),
 *  oldest first — the raw material for the work-item discussion thread. */
export function listTaskMessages(db: DatabaseSync, taskId: string, limit = 200): Message[] {
  const capped = Math.min(Math.max(limit, 1), 500);
  return db
    .prepare('SELECT * FROM messages WHERE task_id = ? ORDER BY ts ASC LIMIT ?')
    .all(taskId, capped) as unknown as Message[];
}

/** Conversation between the boss and one employee (both directions). */
export function listDmWith(db: DatabaseSync, role: string, limit = 50): Message[] {
  const capped = Math.min(Math.max(limit, 1), 500);
  return db
    .prepare(
      `SELECT * FROM messages
       WHERE channel = 'dm' AND (
         (from_role = 'boss' AND to_role = ?) OR (from_role = ? AND to_role = 'boss')
       )
       ORDER BY ts DESC LIMIT ?`,
    )
    .all(role, role, capped)
    .reverse() as unknown as Message[];
}
