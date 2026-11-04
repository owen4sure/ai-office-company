import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db/connection.js';
import { Scheduler } from '../src/scheduler/loop.js';
import { FakeRunner } from '../src/runtime/runner.js';
import { FakeReviewer } from '../src/runtime/reviewRunner.js';
import { getTask } from '../src/core/stateMachine.js';
import { listDmWith } from '../src/bus/messages.js';
import { nowIso } from '../src/core/types.js';

function makeDb() {
  return openDb(':memory:');
}

function insertQueuedTask(
  db: ReturnType<typeof makeDb>,
  payload: Record<string, unknown>,
  extra: { assignee?: string } = {},
): string {
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO tasks (id, title, assignee_role, status, payload_json, created_at, updated_at)
     VALUES (?, 'review test', ?, 'queued', ?, ?, ?)`,
  ).run(id, extra.assignee ?? null, JSON.stringify({ steps: 1, stepMs: 10, ...payload }), ts, ts);
  return id;
}

const waitFor = async (predicate: () => boolean, timeoutMs = 10_000): Promise<void> => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 30));
  }
};

async function runUntil(db: ReturnType<typeof makeDb>, id: string, statuses: string[]) {
  const scheduler = new Scheduler(db, new FakeRunner(), new FakeReviewer(), null, {
    maxConcurrent: 2,
    tickMs: 25,
  });
  scheduler.start();
  try {
    await waitFor(() => statuses.includes(getTask(db, id)?.status ?? ''));
  } finally {
    // Always stop — a leaked interval hangs the whole node:test process.
    await scheduler.stop();
  }
}

test('QA reject → rework → pass', async () => {
  const db = makeDb();
  const id = insertQueuedTask(db, { qaScript: ['reject', 'pass'] });
  await runUntil(db, id, ['done', 'dead_letter']);
  const task = getTask(db, id);
  assert.equal(task?.status, 'done');
  assert.equal(task?.qa_rejections, 1);
  assert.equal(task?.review_feedback, 'scripted reject');
  // Two worker runs happened (original + rework).
  const runs = db.prepare("SELECT * FROM runs WHERE task_id = ? AND kind = 'work'").all(id);
  assert.equal(runs.length, 2);
});

test('three rejections → arbitration accept', async () => {
  const db = makeDb();
  const id = insertQueuedTask(db, {
    qaScript: ['reject', 'reject', 'reject'],
    arbDecision: 'accept',
  });
  await runUntil(db, id, ['done', 'dead_letter']);
  assert.equal(getTask(db, id)?.status, 'done');
  const events = db
    .prepare("SELECT type FROM events WHERE task_id = ? AND type = 'arbitration_verdict'")
    .all(id);
  assert.equal(events.length, 1);
});

test('three rejections → arbitration kill → dead_letter', async () => {
  const db = makeDb();
  const id = insertQueuedTask(db, {
    qaScript: ['reject', 'reject', 'reject'],
    arbDecision: 'kill',
  });
  await runUntil(db, id, ['done', 'dead_letter']);
  assert.equal(getTask(db, id)?.status, 'dead_letter');
});

test('three rejections → arbitration revise → rework with new instructions → pass', async () => {
  const db = makeDb();
  const id = insertQueuedTask(db, {
    qaScript: ['reject', 'reject', 'reject', 'pass'],
    arbDecision: 'revise',
    arbInstructions: '改用方案 B',
  });
  await runUntil(db, id, ['done', 'dead_letter']);
  const task = getTask(db, id);
  assert.equal(task?.status, 'done');
  assert.match(task?.description ?? '', /改用方案 B/);
  assert.equal(task?.qa_rejections, 0); // counter reset by revise... then pass on next visit
});

test('dm task skips QA and posts reply message to boss', async () => {
  const db = makeDb();
  const id = insertQueuedTask(db, { kind: 'dm', skipQa: true }, { assignee: 'coder' });
  await runUntil(db, id, ['done', 'dead_letter']);
  assert.equal(getTask(db, id)?.status, 'done');
  const dm = listDmWith(db, 'coder');
  assert.equal(dm.length, 1);
  assert.equal(dm[0]?.from_role, 'coder');
  assert.equal(dm[0]?.to_role, 'boss');
  assert.ok((dm[0]?.content ?? '').length > 0);
});
