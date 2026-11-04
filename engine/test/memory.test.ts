import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/connection.js';
import { addMemory, retrieveMemories, pruneMemories } from '../src/memory/store.js';
import { buildDailyReport } from '../src/observability/dailyReport.js';
import { runHousekeeping, type HousekeepingOptions } from '../src/scheduler/housekeeping.js';
import { notifyTelegram, telegramConfigured } from '../src/observability/telegram.js';
import { appendEvent } from '../src/bus/events.js';
import { nowIso } from '../src/core/types.js';
import { randomUUID } from 'node:crypto';

function makeDb() {
  return openDb(':memory:');
}

// No openaiCompat in tests: the morning brief is opt-in and hits the network,
// which unit tests must never do (CLAUDE.md rule 13).
function testHousekeepingOpts(): HousekeepingOptions {
  return { wikiDir: mkdtempSync(join(tmpdir(), 'ai-office-wiki-test-')), openaiCompat: null };
}

test('memory retrieval matches Chinese content by bigram overlap', () => {
  const db = makeDb();
  addMemory(db, { owner: 'coder', content: 'Supabase RLS 權限要在 schema 設計時就規劃,事後補很痛苦' });
  addMemory(db, { owner: 'coder', content: '爬蟲遇到 Cloudflare 直接換 Playwright 別硬打 API' });
  addMemory(db, { owner: 'qa', content: '別人的記憶不該被撈到' });

  const hits = retrieveMemories(db, 'coder', '設計 Supabase 資料庫 schema 與 RLS 權限');
  assert.equal(hits.length, 1);
  assert.match(hits[0]?.content ?? '', /RLS/);
  // last_used_at stamped
  const row = db.prepare("SELECT last_used_at FROM memories WHERE content LIKE '%RLS%'").get() as {
    last_used_at: string | null;
  };
  assert.ok(row.last_used_at);
});

test('shared memories are visible to every role; duplicates rejected', () => {
  const db = makeDb();
  addMemory(db, { owner: 'shared', content: '公司產品線預設棧是 Next.js + Supabase + Vercel + Tailwind' });
  addMemory(db, { owner: 'shared', content: '公司產品線預設棧是 Next.js + Supabase + Vercel + Tailwind' });
  const count = db.prepare('SELECT COUNT(*) AS n FROM memories').get() as { n: number };
  assert.equal(count.n, 1);
  const hits = retrieveMemories(db, 'designer', '新專案要用什麼技術棧 Next.js Supabase');
  assert.equal(hits.length, 1);
});

test('prune deprecates stale unused low-confidence memories only', () => {
  const db = makeDb();
  const old = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  db.prepare(
    `INSERT INTO memories (id, owner, tier, content, confidence, status, created_at)
     VALUES (?, 'coder', 'individual', 'stale weak memory entry', 0.4, 'active', ?)`,
  ).run(randomUUID(), old);
  addMemory(db, { owner: 'coder', content: 'fresh useful memory entry here', confidence: 0.9 });

  const pruned = pruneMemories(db);
  assert.equal(pruned, 1);
  const active = db.prepare("SELECT COUNT(*) AS n FROM memories WHERE status = 'active'").get() as {
    n: number;
  };
  assert.equal(active.n, 1);
});

test('daily report compiles done tasks, cost, stuck and pending items', () => {
  const db = makeDb();
  const ts = nowIso();
  const taskId = randomUUID();
  db.prepare(
    `INSERT INTO tasks (id, title, assignee_role, status, created_at, updated_at)
     VALUES (?, '寫爬蟲', 'coder', 'done', ?, ?)`,
  ).run(taskId, ts, ts);
  appendEvent(db, { type: 'task_status_changed', taskId, payload: { from: 'review', to: 'done' } });
  db.prepare(
    `INSERT INTO ledger (ts, task_id, model, input_tokens, output_tokens, cost_usd) VALUES (?, ?, 'haiku', 100, 500, 0.123)`,
  ).run(ts, taskId);
  db.prepare(
    `INSERT INTO tasks (id, title, status, created_at, updated_at) VALUES (?, '卡住的任務', 'dead_letter', ?, ?)`,
  ).run(randomUUID(), ts, ts);
  db.prepare(
    `INSERT INTO decisions (id, ts, kind, title, status) VALUES (?, ?, 'milestone_approval', '待驗收的里程碑', 'pending')`,
  ).run(randomUUID(), ts);

  const report = buildDailyReport(db, new Date(Date.now() - 3600_000).toISOString());
  assert.match(report, /寫爬蟲/);
  assert.match(report, /\$0\.123/);
  assert.match(report, /卡住的任務/);
  assert.match(report, /待驗收的里程碑/);
});

test('housekeeping publishes daily report once per day after 21:00 Taipei', async () => {
  const db = makeDb();
  const opts = testHousekeepingOpts();
  const evening = new Date('2026-07-03T14:30:00Z'); // 22:30 Taipei
  await runHousekeeping(db, opts, evening);
  await runHousekeeping(db, opts, evening); // second call same day: no double fire
  const reports = db
    .prepare("SELECT COUNT(*) AS n FROM messages WHERE channel = 'public' AND from_role = 'scribe'")
    .get() as { n: number };
  assert.equal(reports.n, 1);
  rmSync(opts.wikiDir, { recursive: true, force: true });

  const morning = new Date('2026-07-03T01:00:00Z'); // 09:00 Taipei
  const db2 = makeDb();
  const opts2 = testHousekeepingOpts();
  await runHousekeeping(db2, opts2, morning);
  const none = db2
    .prepare("SELECT COUNT(*) AS n FROM messages WHERE channel = 'public'")
    .get() as { n: number };
  assert.equal(none.n, 0); // no openaiCompat configured → morning brief stays silent
  rmSync(opts2.wikiDir, { recursive: true, force: true });
});

test('housekeeping writes the memory wiki to disk', async () => {
  const db = makeDb();
  addMemory(db, { owner: 'coder', content: 'Supabase RLS 權限要在 schema 設計時就規劃,事後補很痛苦' });
  const opts = testHousekeepingOpts();
  await runHousekeeping(db, opts, new Date('2026-07-03T05:00:00Z')); // 13:00 Taipei
  const { readFileSync, existsSync } = await import('node:fs');
  assert.ok(existsSync(join(opts.wikiDir, 'README.md')));
  const coderNote = readFileSync(join(opts.wikiDir, 'coder.md'), 'utf-8');
  assert.match(coderNote, /Supabase RLS/);
  rmSync(opts.wikiDir, { recursive: true, force: true });
});

test('telegram no-ops safely when unconfigured', async () => {
  const env = {} as NodeJS.ProcessEnv;
  assert.equal(telegramConfigured(env), false);
  assert.equal(await notifyTelegram('hi', env), false);
});
