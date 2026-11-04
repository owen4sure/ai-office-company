import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db/connection.js';
import { Scheduler } from '../src/scheduler/loop.js';
import { recoverOrphans } from '../src/scheduler/recovery.js';
import { FakeRunner, createRun } from '../src/runtime/runner.js';
import { FakeReviewer } from '../src/runtime/reviewRunner.js';
import { getTask } from '../src/core/stateMachine.js';
import { nowIso, type Task } from '../src/core/types.js';

function makeDb() {
  return openDb(':memory:');
}

function insertQueuedTask(
  db: ReturnType<typeof makeDb>,
  payload: Record<string, unknown> = {},
): string {
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO tasks (id, title, status, payload_json, created_at, updated_at)
     VALUES (?, 'sched test', 'queued', ?, ?, ?)`,
  ).run(id, JSON.stringify(payload), ts, ts);
  return id;
}

const waitFor = async (predicate: () => boolean, timeoutMs = 10_000): Promise<void> => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 50));
  }
};

test('scheduler drives a queued task to done', async () => {
  const db = makeDb();
  const id = insertQueuedTask(db, { steps: 2, stepMs: 20 });
  const scheduler = new Scheduler(db, new FakeRunner(), new FakeReviewer(), null, { maxConcurrent: 2, tickMs: 50 });
  scheduler.start();
  await waitFor(() => getTask(db, id)?.status === 'done');
  await scheduler.stop();
  const runs = db.prepare('SELECT * FROM runs WHERE task_id = ?').all(id);
  assert.equal(runs.length, 1);
});

test('failing task retries then dead-letters', async () => {
  const db = makeDb();
  const id = insertQueuedTask(db, { steps: 2, stepMs: 10, failOnStep: 1 });
  db.prepare('UPDATE tasks SET max_retries = 1 WHERE id = ?').run(id);
  const scheduler = new Scheduler(db, new FakeRunner(), new FakeReviewer(), null, { maxConcurrent: 1, tickMs: 30 });
  scheduler.start();
  await waitFor(() => getTask(db, id)?.status === 'dead_letter');
  await scheduler.stop();
  const task = getTask(db, id);
  assert.equal(task?.retry_count, 2); // initial try + 1 retry, both bumped
});

test('concurrency cap is respected', async () => {
  const db = makeDb();
  for (let i = 0; i < 5; i += 1) insertQueuedTask(db, { steps: 3, stepMs: 60 });
  const scheduler = new Scheduler(db, new FakeRunner(), new FakeReviewer(), null, { maxConcurrent: 2, tickMs: 20 });
  scheduler.start();
  await waitFor(() => {
    const n = db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status = 'running'").get() as {
      n: number;
    };
    return n.n > 0;
  });
  const running = db
    .prepare("SELECT COUNT(*) AS n FROM tasks WHERE status = 'running'")
    .get() as { n: number };
  assert.ok(running.n <= 2, `expected <=2 running, got ${running.n}`);
  await waitFor(() => {
    const n = db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status = 'done'").get() as {
      n: number;
    };
    return n.n === 5;
  });
  await scheduler.stop();
});

test('recovery requeues orphaned running task', () => {
  const db = makeDb();
  const id = insertQueuedTask(db);
  // Simulate a crash: task claimed and run created, then process died.
  const task = getTask(db, id) as Task;
  db.prepare("UPDATE tasks SET status = 'running' WHERE id = ?").run(id);
  createRun(db, { ...task, status: 'running' }, null);

  const recovered = recoverOrphans(db);
  assert.equal(recovered, 1);
  const after = getTask(db, id);
  assert.equal(after?.status, 'queued');
  assert.equal(after?.retry_count, 1);
  const run = db.prepare('SELECT * FROM runs WHERE task_id = ?').get(id) as {
    status: string;
    end_reason: string;
  };
  assert.equal(run.status, 'interrupted');
  assert.equal(run.end_reason, 'engine_restart');
});

test('recovery dead-letters when retries exhausted', () => {
  const db = makeDb();
  const id = insertQueuedTask(db);
  db.prepare("UPDATE tasks SET status = 'running', retry_count = 3, max_retries = 3 WHERE id = ?").run(id);
  const task = getTask(db, id) as Task;
  createRun(db, task, null);
  recoverOrphans(db);
  assert.equal(getTask(db, id)?.status, 'dead_letter');
});
