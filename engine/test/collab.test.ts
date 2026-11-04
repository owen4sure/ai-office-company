import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db/connection.js';
import { Scheduler } from '../src/scheduler/loop.js';
import { FakeReviewer } from '../src/runtime/reviewRunner.js';
import type { Runner, RunOutcome } from '../src/runtime/runner.js';
import { getTask } from '../src/core/stateMachine.js';
import { addMessage } from '../src/bus/messages.js';
import { buildTaskThread, commentOnTask } from '../src/api/board.js';
import { nowIso, type Run, type Task } from '../src/core/types.js';

function makeDb() {
  return openDb(':memory:');
}

function insertQueuedTask(db: ReturnType<typeof makeDb>): string {
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO tasks (id, title, assignee_role, status, payload_json, created_at, updated_at)
     VALUES (?, 'collab test', 'coder', 'queued', '{}', ?, ?)`,
  ).run(id, ts, ts);
  return id;
}

const waitFor = async (predicate: () => boolean, timeoutMs = 10_000): Promise<void> => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 40));
  }
};

/** First run asks the boss (pauses); after the boss replies, the second run
 *  succeeds — mimics the ask_boss tool without touching the real Agent SDK. */
class AskBossThenFinish implements Runner {
  calls = 0;
  async execute(db: ReturnType<typeof makeDb>, task: Task, _run: Run): Promise<RunOutcome> {
    this.calls += 1;
    if (this.calls === 1) {
      addMessage(db, {
        channel: 'ask',
        fromRole: task.assignee_role ?? 'coder',
        toRole: 'boss',
        taskId: task.id,
        content: '要用哪個資料來源?',
      });
      return { ok: false, retryable: false, blockedForBoss: true, bossQuestion: '要用哪個資料來源?', summary: '等老闆' };
    }
    return { ok: true, retryable: false, summary: '照老闆指示完成' };
  }
}

test('ask_boss pauses the item, the boss reply resumes it, and the thread carries both', async () => {
  const db = makeDb();
  const id = insertQueuedTask(db);
  const runner = new AskBossThenFinish();
  const scheduler = new Scheduler(db, runner, new FakeReviewer(), null, { maxConcurrent: 1, tickMs: 30 });
  scheduler.start();

  try {
    // First run pauses waiting for the boss.
    await waitFor(() => getTask(db, id)?.status === 'blocked');
    const blocked = getTask(db, id);
    assert.equal(blocked?.wake_condition, 'boss_reply');
    assert.match(blocked?.blocked_reason ?? '', /資料來源/);

    // Boss replies on the card → item wakes back to the queue.
    let resumed: unknown = null;
    commentOnTask(db, id, { content: '用官方年報就好' }, (_s, payload) => {
      resumed = payload;
    });
    assert.equal((resumed as { resumed?: boolean }).resumed, true);
    assert.equal(getTask(db, id)?.status, 'queued');

    // Second run now succeeds → QA (FakeReviewer passes) → done.
    await waitFor(() => getTask(db, id)?.status === 'done');
    assert.equal(runner.calls, 2);

    // The thread carries the worker's question and the boss's answer.
    const thread = buildTaskThread(db, id);
    const texts = thread.map((t) => t.text).join(' | ');
    assert.match(texts, /資料來源/);
    assert.match(texts, /官方年報/);
  } finally {
    await scheduler.stop();
  }
});
