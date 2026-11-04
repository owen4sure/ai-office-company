import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db/connection.js';
import {
  transition,
  IllegalTransitionError,
  getTask,
  bumpRetry,
} from '../src/core/stateMachine.js';
import { listEvents } from '../src/bus/events.js';
import { nowIso } from '../src/core/types.js';

function makeDb() {
  return openDb(':memory:');
}

function insertTask(db: ReturnType<typeof makeDb>, status = 'draft'): string {
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO tasks (id, title, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(id, 'test task', status, ts, ts);
  return id;
}

test('happy path walks draft → done', () => {
  const db = makeDb();
  const id = insertTask(db);
  for (const to of ['planned', 'queued', 'running', 'review', 'done'] as const) {
    transition(db, id, to);
  }
  assert.equal(getTask(db, id)?.status, 'done');
});

test('illegal transition throws and does not change status', () => {
  const db = makeDb();
  const id = insertTask(db);
  assert.throws(() => transition(db, id, 'done'), IllegalTransitionError);
  assert.equal(getTask(db, id)?.status, 'draft');
});

test('done is terminal', () => {
  const db = makeDb();
  const id = insertTask(db, 'done');
  assert.throws(() => transition(db, id, 'queued'), IllegalTransitionError);
});

test('blocked requires reason and wake condition defaults', () => {
  const db = makeDb();
  const id = insertTask(db, 'running');
  const task = transition(db, id, 'blocked', {
    blockedReason: 'waiting for quota',
    wakeCondition: 'quota_restored',
  });
  assert.equal(task.blocked_reason, 'waiting for quota');
  assert.equal(task.wake_condition, 'quota_restored');
  const unblocked = transition(db, id, 'queued');
  assert.equal(unblocked.blocked_reason, null);
});

test('every transition writes an event', () => {
  const db = makeDb();
  const id = insertTask(db);
  transition(db, id, 'planned');
  transition(db, id, 'queued');
  const events = listEvents(db, { taskId: id });
  const types = events.map((e) => e.type);
  assert.equal(types.filter((t) => t === 'task_status_changed').length, 2);
});

test('dead_letter can be manually requeued', () => {
  const db = makeDb();
  const id = insertTask(db, 'dead_letter');
  transition(db, id, 'queued');
  assert.equal(getTask(db, id)?.status, 'queued');
});

test('bumpRetry increments counter', () => {
  const db = makeDb();
  const id = insertTask(db);
  assert.equal(bumpRetry(db, id), 1);
  assert.equal(bumpRetry(db, id), 2);
});
