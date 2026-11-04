import type { DatabaseSync } from 'node:sqlite';
import { appendEvent } from '../bus/events.js';
import { bumpRetry, transition } from '../core/stateMachine.js';
import { finishRun } from '../runtime/runner.js';
import type { Run, Task } from '../core/types.js';

/**
 * Crash recovery. On boot, any run still marked 'running' belongs to a dead
 * process: close it out, then walk its task through failed -> queued (retry)
 * or failed -> dead_letter (retries exhausted). Everything leaves a trail in
 * the event stream.
 */
export function recoverOrphans(db: DatabaseSync): number {
  const orphans = db
    .prepare("SELECT * FROM runs WHERE status = 'running'")
    .all() as unknown as Run[];

  for (const run of orphans) {
    finishRun(db, run.id, 'interrupted', 'engine_restart');
    appendEvent(db, {
      type: 'run_interrupted',
      taskId: run.task_id,
      runId: run.id,
      payload: { reason: 'engine_restart' },
    });
    recoverTask(db, run.task_id);
  }
  return orphans.length + recoverStrandedTasks(db);
}

/** Crash-window sweep: tasks left in states no scheduler path ever claims.
 *  - 'running' with no live run (killed between finishRun and transition)
 *  - 'rejected' (killed between the rejected hop and its follow-up)
 *  Review tasks need no sweep: they stay 'review', which claimReview re-picks. */
function recoverStrandedTasks(db: DatabaseSync): number {
  let recovered = 0;
  const stuckRunning = db
    .prepare(
      `SELECT * FROM tasks WHERE status = 'running' AND id NOT IN
       (SELECT task_id FROM runs WHERE status = 'running')`,
    )
    .all() as unknown as Task[];
  for (const task of stuckRunning) {
    appendEvent(db, { type: 'task_recovered', taskId: task.id, payload: { from: 'running' } });
    recoverTask(db, task.id);
    recovered += 1;
  }

  const stuckRejected = db
    .prepare("SELECT * FROM tasks WHERE status = 'rejected'")
    .all() as unknown as Task[];
  for (const task of stuckRejected) {
    appendEvent(db, { type: 'task_recovered', taskId: task.id, payload: { from: 'rejected' } });
    // 3+ strikes belong to arbitration (review); otherwise back to rework.
    transition(db, task.id, task.qa_rejections >= 3 ? 'review' : 'queued', {
      reason: 'recovered from crash window',
    });
    recovered += 1;
  }
  return recovered;
}

function recoverTask(db: DatabaseSync, taskId: string): void {
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
    | Task
    | undefined;
  if (!task || task.status !== 'running') return;

  transition(db, taskId, 'failed', { reason: 'engine_restart' });
  const retries = bumpRetry(db, taskId);
  if (retries <= task.max_retries) {
    transition(db, taskId, 'queued', { reason: `auto retry ${retries}/${task.max_retries}` });
  } else {
    transition(db, taskId, 'dead_letter', { reason: 'retries exhausted after restart' });
  }
}
