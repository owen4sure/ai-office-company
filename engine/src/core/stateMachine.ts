import type { DatabaseSync } from 'node:sqlite';
import { appendEvent } from '../bus/events.js';
import { nowIso, type Task, type TaskStatus, TASK_STATUSES } from './types.js';

/**
 * The ONLY legal way to change a task's status. Validates the transition,
 * updates the row with an optimistic guard, and records an event — atomically
 * from the caller's point of view (node:sqlite is synchronous).
 */
const LEGAL: Readonly<Record<TaskStatus, readonly TaskStatus[]>> = {
  draft: ['planned', 'cancelled'],
  planned: ['queued', 'cancelled'],
  queued: ['running', 'cancelled'],
  running: ['review', 'blocked', 'failed', 'cancelled'],
  blocked: ['queued', 'cancelled'],
  review: ['done', 'rejected', 'cancelled'],
  rejected: ['queued', 'review', 'dead_letter', 'cancelled'], // review = arbitration path
  failed: ['queued', 'dead_letter', 'cancelled'],
  done: [],
  dead_letter: ['queued', 'cancelled'], // cancel = the boss's escape hatch
  cancelled: [],
};

export class IllegalTransitionError extends Error {
  constructor(taskId: string, from: string, to: string) {
    super(`Illegal transition for task ${taskId}: ${from} -> ${to}`);
    this.name = 'IllegalTransitionError';
  }
}

export class TransitionConflictError extends Error {
  constructor(taskId: string) {
    super(`Concurrent status change detected for task ${taskId}`);
    this.name = 'TransitionConflictError';
  }
}

export interface TransitionOptions {
  readonly reason?: string;
  readonly blockedReason?: string;
  readonly wakeCondition?: string;
  readonly resultSummary?: string;
  readonly agentRole?: string;
}

export function getTask(db: DatabaseSync, taskId: string): Task | null {
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  return (row as unknown as Task) ?? null;
}

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return LEGAL[from].includes(to);
}

export function transition(
  db: DatabaseSync,
  taskId: string,
  to: TaskStatus,
  opts: TransitionOptions = {},
): Task {
  if (!TASK_STATUSES.includes(to)) {
    throw new IllegalTransitionError(taskId, '(any)', to);
  }
  const task = getTask(db, taskId);
  if (!task) throw new Error(`Task not found: ${taskId}`);
  if (!canTransition(task.status, to)) {
    throw new IllegalTransitionError(taskId, task.status, to);
  }

  const ts = nowIso();
  const result = db
    .prepare(
      `UPDATE tasks
       SET status = ?, updated_at = ?,
           blocked_reason = ?, wake_condition = ?,
           result_summary = COALESCE(?, result_summary)
       WHERE id = ? AND status = ?`,
    )
    .run(
      to,
      ts,
      to === 'blocked' ? (opts.blockedReason ?? 'unspecified') : null,
      to === 'blocked' ? (opts.wakeCondition ?? 'manual') : null,
      opts.resultSummary ?? null,
      taskId,
      task.status,
    );
  if (result.changes === 0) throw new TransitionConflictError(taskId);

  appendEvent(db, {
    type: 'task_status_changed',
    taskId,
    projectId: task.project_id,
    agentRole: opts.agentRole ?? null,
    payload: { from: task.status, to, reason: opts.reason ?? null },
  });

  const updated = getTask(db, taskId);
  if (!updated) throw new Error(`Task vanished mid-transition: ${taskId}`);
  return updated;
}

/** Increment retry counter and return the new count. Kept here so all retry
 *  bookkeeping lives next to the state machine. */
export function bumpRetry(db: DatabaseSync, taskId: string): number {
  db.prepare(
    'UPDATE tasks SET retry_count = retry_count + 1, updated_at = ? WHERE id = ?',
  ).run(nowIso(), taskId);
  const task = getTask(db, taskId);
  if (!task) throw new Error(`Task not found: ${taskId}`);
  return task.retry_count;
}
