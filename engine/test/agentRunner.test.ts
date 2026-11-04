import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db/connection.js';
import { findResumableSession, recordUsage } from '../src/runtime/agentRunner.js';
import { createRun } from '../src/runtime/runner.js';
import { allowedToolsForRole } from '../src/runtime/toolPolicy.js';
import { buildSystemPrompt, buildTaskPrompt } from '../src/runtime/agentPrompt.js';
import { nowIso, type Task } from '../src/core/types.js';

function makeDb() {
  return openDb(':memory:');
}

function insertTask(db: ReturnType<typeof makeDb>): Task {
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO tasks (id, title, description, acceptance, status, created_at, updated_at)
     VALUES (?, 'build tool', 'a small tool', 'it must run', 'running', ?, ?)`,
  ).run(id, ts, ts);
  return db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as unknown as Task;
}

test('findResumableSession returns latest interrupted session', () => {
  const db = makeDb();
  const task = insertTask(db);
  const run1 = createRun(db, task, 'sonnet');
  db.prepare("UPDATE runs SET status = 'interrupted', session_id = 'sess-old' WHERE id = ?").run(run1.id);
  const run2 = createRun(db, task, 'sonnet');
  assert.equal(findResumableSession(db, task.id, run2.id), 'sess-old');
});

test('findResumableSession ignores completed runs and self', () => {
  const db = makeDb();
  const task = insertTask(db);
  const run1 = createRun(db, task, 'sonnet');
  db.prepare("UPDATE runs SET status = 'done', session_id = 'sess-done' WHERE id = ?").run(run1.id);
  const run2 = createRun(db, task, 'sonnet');
  assert.equal(findResumableSession(db, task.id, run2.id), null);
});

test('recordUsage writes run usage and a ledger row', () => {
  const db = makeDb();
  const task = insertTask(db);
  const run = createRun(db, task, 'haiku');
  recordUsage(db, task, run, {
    total_cost_usd: 0.0123,
    usage: { input_tokens: 1000, output_tokens: 250 },
  });
  const runRow = db.prepare('SELECT * FROM runs WHERE id = ?').get(run.id) as {
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
  };
  assert.equal(runRow.input_tokens, 1000);
  assert.equal(runRow.output_tokens, 250);
  const ledger = db.prepare('SELECT * FROM ledger WHERE task_id = ?').all(task.id);
  assert.equal(ledger.length, 1);
});

test('tool policy: researcher cannot edit or run bash, coder can', () => {
  const researcher = allowedToolsForRole('researcher');
  assert.ok(!researcher.includes('Edit'));
  assert.ok(!researcher.includes('Bash'));
  const coder = allowedToolsForRole('coder');
  assert.ok(coder.includes('Bash'));
  assert.ok(coder.includes('Edit'));
});

test('unknown role falls back to read-only tools', () => {
  const tools = allowedToolsForRole('nobody');
  assert.deepEqual(tools, ['Read', 'Glob', 'Grep']);
});

test('prompts include acceptance and resume notice', () => {
  const db = makeDb();
  const task = insertTask(db);
  const sys = buildSystemPrompt({ role: 'coder', displayName: '工程師 阿碼', persona: '手快' });
  assert.match(sys, /阿碼/);
  const fresh = buildTaskPrompt(task, false);
  assert.match(fresh, /驗收標準/);
  const resumed = buildTaskPrompt(task, true);
  assert.match(resumed, /接續任務/);
});
