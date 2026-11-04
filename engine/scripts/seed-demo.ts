/**
 * Demo seed — fills the office with realistic-looking sample data so the
 * Boss Dashboard comes alive on first launch. 100% offline: every task
 * payload is {"runner":"fake"}, so nothing here ever burns real tokens.
 *
 *   cd engine && npm run seed:demo
 *
 * Safety: refuses to touch a database that already has projects
 * (point AI_OFFICE_DB at a scratch file to try it elsewhere).
 */
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db/connection.js';
import { seedAgents } from '../src/db/seed.js';
import type { DatabaseSync } from 'node:sqlite';

const FAKE = JSON.stringify({ runner: 'fake' });

function iso(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

function main(): void {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  const existing = db.prepare('SELECT COUNT(*) AS n FROM projects').get() as { n: number };
  if (existing.n > 0) {
    console.error(
      `Refusing to seed: ${config.dbPath} already has ${existing.n} project(s).\n` +
        'Run against a scratch db instead:  AI_OFFICE_DB=./demo.db npm run seed:demo',
    );
    process.exit(1);
  }
  seedAgents(db);
  seedProjects(db);
  seedRunsAndLedger(db);
  seedMessages(db);
  seedDecisions(db);
  seedMemories(db);
  seedEvents(db);
  db.close();
  console.log(`Demo office seeded into ${config.dbPath}`);
  console.log('Start the engine (npm run dev) and the dashboard to explore it.');
}

/* ---------- projects / milestones / tasks ---------- */

interface TaskSeed {
  readonly id: string;
  readonly milestone: string | null;
  readonly title: string;
  readonly role: string;
  readonly status: string;
  readonly acceptance: string;
  readonly summary?: string;
  readonly rejections?: number;
  readonly feedback?: string;
  readonly createdMin: number;
}

function seedProjects(db: DatabaseSync): void {
  const insertProject = db.prepare(
    `INSERT INTO projects (id, name, goal, pipeline, priority, trust_level, status, workdir, prd, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
  );
  const insertMilestone = db.prepare(
    `INSERT INTO milestones (id, project_id, title, acceptance, depends_on_json, status, position)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertTask = db.prepare(
    `INSERT INTO tasks (id, project_id, milestone_id, title, description, assignee_role, priority, status,
       acceptance, payload_json, result_summary, qa_rejections, review_feedback, created_at, updated_at)
     VALUES (?, ?, ?, ?, '', ?, 2, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  // ── Project 1: SaaS build, 60% through, one task live right now ──
  insertProject.run(
    'demo-p1', 'Habitly — 習慣追蹤 SaaS', '做一個支援每日打卡、連續紀錄與統計儀表板的習慣追蹤 SaaS(Next.js + Supabase)。',
    'P1', 1, 'L1', 'active',
    '# Habitly PRD(節錄)\n\n目標:個人習慣追蹤,支援打卡、streak、週統計。\n\n驗收:E2E 走完「建立習慣→打卡 7 天→看到統計圖」。',
    iso(2880), iso(6),
  );
  const p1Milestones: Array<[string, string, string, string]> = [
    ['demo-m11', '資料模型與 Auth', 'schema migration 可重放;註冊登入 E2E 通過', 'done'],
    ['demo-m12', '習慣 CRUD 與每日打卡', '打卡冪等;時區以使用者所在地計日', 'done'],
    ['demo-m13', '提醒與 Streak 計算', 'streak 跨日/跨月正確;漏打卡歸零規則有測試', 'done'],
    ['demo-m14', '統計儀表板', '週/月完成率圖表;空資料有友善狀態', 'active'],
    ['demo-m15', '部署與 E2E', 'Vercel preview 全流程通過', 'pending'],
  ];
  p1Milestones.forEach(([id, title, acceptance, status], i) => {
    const deps = i === 0 ? '[]' : JSON.stringify([p1Milestones[i - 1][0]]);
    insertMilestone.run(id, 'demo-p1', title, acceptance, deps, status, i);
  });
  const p1Tasks: TaskSeed[] = [
    { id: 'demo-t111', milestone: 'demo-m11', title: '設計 habits/checkins 資料表與 RLS', role: 'coder', status: 'done', acceptance: 'migration 可重放;RLS 擋跨用戶讀寫', summary: 'schema + RLS 完成,附 12 個 policy 測試', createdMin: 2800 },
    { id: 'demo-t112', milestone: 'demo-m11', title: 'Supabase Auth 接入與 session 管理', role: 'coder', status: 'done', acceptance: '註冊/登入/登出 E2E 通過', summary: 'Auth 完成,E2E 3 條通過', createdMin: 2700 },
    { id: 'demo-t121', milestone: 'demo-m12', title: '習慣 CRUD API 與打卡冪等', role: 'coder', status: 'done', acceptance: '重複打卡不重計;刪除軟刪', summary: 'CRUD + 冪等打卡完成', rejections: 1, feedback: '第一版重複打卡會 +2,退回重做後通過', createdMin: 2500 },
    { id: 'demo-t131', milestone: 'demo-m13', title: 'Streak 計算引擎(跨時區)', role: 'coder', status: 'done', acceptance: '跨日/跨月/DST 案例全過', summary: '17 個邊界測試全綠', createdMin: 2000 },
    { id: 'demo-t132', milestone: 'demo-m13', title: '提醒排程與靜音時段', role: 'coder', status: 'done', acceptance: '靜音時段不發提醒', summary: '完成,含使用者時區設定', createdMin: 1900 },
    { id: 'demo-t141', milestone: 'demo-m14', title: '完成率圖表元件(週/月)', role: 'designer', status: 'done', acceptance: '空資料有 empty state;深色模式可讀', summary: '圖表元件交付,含 4 個狀態', createdMin: 900 },
    { id: 'demo-t142', milestone: 'demo-m14', title: '週報統計 API(聚合查詢)', role: 'coder', status: 'running', acceptance: '單查詢 < 50ms(1 年資料量)', createdMin: 240 },
    { id: 'demo-t143', milestone: 'demo-m14', title: '儀表板頁面整合', role: 'coder', status: 'planned', acceptance: 'E2E:打卡後統計即時更新', createdMin: 240 },
  ];
  insertTasks(insertTask, 'demo-p1', p1Tasks);

  // ── Project 2: small tool, milestone finished, waiting for boss sign-off (L0) ──
  insertProject.run(
    'demo-p2', '內部週報自動化', '每週五自動彙整 git log 與任務完成清單,生成中文週報寄到信箱。',
    'P3', 2, 'L0', 'awaiting_approval', null,
    iso(1600), iso(45),
  );
  insertMilestone.run('demo-m21', 'demo-p2', '週報生成 CLI', '跑一次產出完整週報 markdown;空週有合理輸出', '[]', 'done', 0);
  insertMilestone.run('demo-m22', 'demo-p2', '排程與寄送', 'launchd 每週五 17:00 觸發;寄送失敗會重試', JSON.stringify(['demo-m21']), 'pending', 1);
  insertTasks(insertTask, 'demo-p2', [
    { id: 'demo-t211', milestone: 'demo-m21', title: '週報生成器(git log + 任務彙整)', role: 'coder', status: 'done', acceptance: '產出 markdown 含本週完成/進行中/風險三節', summary: '完成,支援 --week 參數回溯', createdMin: 1500 },
    { id: 'demo-t212', milestone: 'demo-m21', title: '週報文案潤飾模板', role: 'scribe', status: 'done', acceptance: '非工程主管讀得懂', summary: '模板完成,附兩種語氣', createdMin: 1400 },
    { id: 'demo-t221', milestone: 'demo-m22', title: 'launchd 排程與寄送', role: 'devops', status: 'planned', acceptance: '週五 17:00 自動寄出', createdMin: 1300 },
  ]);

  // ── Project 3: research, fully delivered ──
  insertProject.run(
    'demo-p3', '競品調研:AI 客服市場', '調研 AI 客服 SaaS 市場前十名玩家的定價、功能矩陣與市場缺口,產出決策報告。',
    'P4', 3, 'L2', 'done', null,
    iso(4300), iso(1100),
  );
  insertMilestone.run('demo-m31', 'demo-p3', '資料蒐集與交叉驗證', '每個關鍵主張至少兩個獨立來源', '[]', 'done', 0);
  insertMilestone.run('demo-m32', 'demo-p3', '分析報告', '含定價矩陣、功能對比、三個市場缺口', JSON.stringify(['demo-m31']), 'done', 1);
  insertTasks(insertTask, 'demo-p3', [
    { id: 'demo-t311', milestone: 'demo-m31', title: '前十名玩家定價與功能盤點', role: 'researcher', status: 'done', acceptance: '含來源連結;定價以官網為準', summary: '盤點 12 家,來源 31 條', createdMin: 4200 },
    { id: 'demo-t312', milestone: 'demo-m31', title: '來源抽查與矛盾標記', role: 'qa', status: 'done', acceptance: '抽查 20% 主張', summary: '抽查通過,2 條主張補來源', createdMin: 3800 },
    { id: 'demo-t321', milestone: 'demo-m32', title: '彙整決策報告', role: 'scribe', status: 'done', acceptance: '10 頁內;結論先行', summary: '報告交付:三個缺口 + 建議切入點', createdMin: 3400 },
  ]);

  // ── Project 4: plan drafted, waiting for boss approval (L0 gate) ──
  insertProject.run(
    'demo-p4', 'Pomodoro 行動 App MVP', '兩週內做出可上 TestFlight 的番茄鐘 App:計時、統計、每日目標。',
    'P1', 2, 'L0', 'awaiting_plan_approval',
    '# Pomodoro MVP 計畫(待簽核)\n\n里程碑:1) 計時核心 2) 統計與目標 3) TestFlight 上架。\n\n預估:12 個任務,兩週。',
    iso(300), iso(120),
  );
  insertMilestone.run('demo-m41', 'demo-p4', '計時核心', '背景計時準確;中斷恢復', '[]', 'pending', 0);
  insertMilestone.run('demo-m42', 'demo-p4', '統計與每日目標', '完成數/專注分鐘統計正確', JSON.stringify(['demo-m41']), 'pending', 1);
  insertTasks(insertTask, 'demo-p4', [
    { id: 'demo-t411', milestone: 'demo-m41', title: '計時引擎與背景模式', role: 'coder', status: 'draft', acceptance: '鎖屏 25 分鐘誤差 < 1s', createdMin: 280 },
    { id: 'demo-t412', milestone: 'demo-m41', title: '計時畫面 UI', role: 'designer', status: 'draft', acceptance: '單手可操作;深色模式', createdMin: 280 },
  ]);
}

function insertTasks(stmt: ReturnType<DatabaseSync['prepare']>, projectId: string, tasks: TaskSeed[]): void {
  for (const t of tasks) {
    stmt.run(
      t.id, projectId, t.milestone, t.title, t.role, t.status, t.acceptance, FAKE,
      t.summary ?? null, t.rejections ?? 0, t.feedback ?? null, iso(t.createdMin), iso(Math.max(t.createdMin - 60, 1)),
    );
  }
}

/* ---------- runs + ledger (cost history for the stats page) ---------- */

function seedRunsAndLedger(db: DatabaseSync): void {
  const insertRun = db.prepare(
    `INSERT INTO runs (id, task_id, session_id, model, kind, status, started_at, ended_at, end_reason, input_tokens, output_tokens, cost_usd)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertLedger = db.prepare(
    `INSERT INTO ledger (ts, run_id, task_id, model, input_tokens, output_tokens, cost_usd)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const doneRuns: Array<[string, string, number, number, number, number]> = [
    // [taskId, model, startedMin, durationMin, outTokens, costUsd]
    ['demo-t111', 'sonnet', 2790, 14, 9800, 0.21],
    ['demo-t112', 'sonnet', 2690, 11, 7200, 0.16],
    ['demo-t121', 'sonnet', 2490, 18, 12400, 0.29],
    ['demo-t131', 'sonnet', 1990, 16, 11000, 0.26],
    ['demo-t132', 'sonnet', 1890, 9, 6100, 0.13],
    ['demo-t141', 'sonnet', 890, 12, 8300, 0.19],
    ['demo-t211', 'sonnet', 1490, 10, 6900, 0.15],
    ['demo-t212', 'haiku', 1390, 4, 2100, 0.02],
    ['demo-t311', 'sonnet', 4190, 22, 15800, 0.37],
    ['demo-t312', 'sonnet', 3790, 8, 4400, 0.10],
    ['demo-t321', 'haiku', 3390, 6, 5200, 0.04],
  ];
  doneRuns.forEach(([taskId, model, startedMin, durMin, outTokens, cost], i) => {
    const runId = `demo-r${i + 1}`;
    const inTokens = outTokens * 3;
    insertRun.run(runId, taskId, `demo-session-${i + 1}`, model, 'work', 'done', iso(startedMin), iso(startedMin - durMin), 'completed', inTokens, outTokens, cost);
    insertLedger.run(iso(startedMin - durMin), runId, taskId, model, inTokens, outTokens, cost);
  });
  // The task that is live right now (makes 阿碼 show as "working").
  insertRun.run('demo-r-live', 'demo-t142', 'demo-session-live', 'sonnet', 'work', 'running', iso(18), null, null, 12000, 3900, 0.11);
  insertLedger.run(iso(2), 'demo-r-live', 'demo-t142', 'sonnet', 12000, 3900, 0.11);
  // A QA review run from earlier today.
  insertRun.run('demo-r-qa', 'demo-t141', 'demo-session-qa', 'sonnet', 'qa', 'done', iso(860), iso(855), 'completed', 5200, 900, 0.05);
  insertLedger.run(iso(855), 'demo-r-qa', 'demo-t141', 'sonnet', 5200, 900, 0.05);
}

/* ---------- messages (DM drawers + ask bus) ---------- */

function seedMessages(db: DatabaseSync): void {
  const insert = db.prepare(
    `INSERT INTO messages (id, ts, channel, from_role, to_role, task_id, content) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const rows: Array<[number, string, string, string | null, string | null, string]> = [
    [1300, 'dm', 'boss', 'pm', null, 'Habitly 的統計頁,週視圖優先做,月視圖可以晚一點。'],
    [1290, 'dm', 'pm', 'boss', null, '收到。我把月視圖移到 M4 的第二批,驗收標準已同步更新。順便問:統計要含「最佳連續紀錄」嗎?'],
    [1280, 'dm', 'boss', 'pm', null, '要,放在週視圖右上角。'],
    [400, 'dm', 'boss', 'coder', 'demo-t142', '週報 API 進度如何?'],
    [390, 'dm', 'coder', 'boss', 'demo-t142', '聚合查詢寫完了,正在打一年份假資料測效能。目前 38ms,低於驗收線,今天內送驗。'],
    [880, 'ask', 'coder', 'architect', 'demo-t142', '統計聚合要不要建 materialized view?資料量一年約 36 萬列。'],
    [875, 'ask', 'architect', 'coder', 'demo-t142', '不要。這個量級加對索引就夠,別過度工程。'],
    [3500, 'dm', 'boss', 'researcher', null, '調研報告記得把「定價策略」單獨拉一節。'],
    [3490, 'dm', 'researcher', 'boss', null, '好的,我會附上 12 家的定價截圖存證,結論先行。'],
  ];
  rows.forEach(([min, channel, from, to, taskId, content], i) => {
    insert.run(`demo-msg-${i + 1}`, iso(min), channel, from, to, taskId, content);
  });
}

/* ---------- decisions (boss inbox) ---------- */

function seedDecisions(db: DatabaseSync): void {
  const insert = db.prepare(
    `INSERT INTO decisions (id, ts, kind, title, body, status, decided_at, decision, project_id, task_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  insert.run(
    'demo-d1', iso(45), 'milestone_approval',
    '【內部週報自動化】里程碑完成待驗收:週報生成 CLI',
    '驗收標準:跑一次產出完整週報 markdown;空週有合理輸出\n核准後才會繼續下一個里程碑(此專案為 L0 陪跑檔位)。',
    'pending', null, null, 'demo-p2', null,
  );
  insert.run(
    'demo-d2', iso(120), 'plan_approval',
    '【Pomodoro 行動 App MVP】計畫完成,待老闆簽核',
    'PM 沛沛交出計畫:3 個里程碑、12 個任務,預估兩週。核准後開工(L0 檔位)。',
    'pending', null, null, 'demo-p4', null,
  );
  insert.run(
    'demo-d3', iso(2400), 'plan_approval',
    '【Habitly】計畫完成,待老闆簽核',
    'PM 沛沛交出計畫:5 個里程碑。',
    'approved', iso(2350), '核准,先做核心流程。', 'demo-p1', null,
  );
}

/* ---------- memories (what the company has learned) ---------- */

function seedMemories(db: DatabaseSync): void {
  const insert = db.prepare(
    `INSERT INTO memories (id, owner, tier, content, confidence, status, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
  );
  const rows: Array<[string, string, string, number, number]> = [
    ['coder', 'individual', '打卡類 API 一律先想冪等:同一天重複請求不可重計(Habitly 被 QA 退過一次)。', 0.9, 2400],
    ['coder', 'individual', 'Supabase RLS policy 要連同 service role 的繞過路徑一起測,只測 anon key 會漏。', 0.85, 2700],
    ['qa', 'individual', '統計類功能必驗空資料狀態,空頁面壞掉是最常見退件原因。', 0.9, 880],
    ['demo-p1', 'project', 'Habitly 的日界線以使用者時區為準,所有跨日邏輯統一走 dayBoundary() helper。', 0.95, 1900],
    ['company', 'company', '調研報告「結論先行 + 來源附錄」的格式老闆讀最快,之後 P4 管線沿用。', 0.8, 3300],
  ];
  rows.forEach(([owner, tier, content, confidence, min], i) => {
    insert.run(`demo-mem-${i + 1}`, owner, tier, content, confidence, iso(min), iso(Math.max(min - 800, 5)));
  });
}

/* ---------- events (the activity feed + office view bubbles) ---------- */

function seedEvents(db: DatabaseSync): void {
  const insert = db.prepare(
    `INSERT INTO events (ts, type, task_id, run_id, project_id, agent_role, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const ev = (min: number, type: string, opts: { task?: string; run?: string; project?: string; role?: string; payload?: Record<string, unknown> } = {}): void => {
    insert.run(iso(min), type, opts.task ?? null, opts.run ?? null, opts.project ?? null, opts.role ?? null, JSON.stringify(opts.payload ?? {}));
  };

  ev(4320, 'project_created', { project: 'demo-p3', payload: { name: '競品調研:AI 客服市場' } });
  ev(4310, 'plan_created', { project: 'demo-p3', role: 'pm', payload: { pipeline: 'P4', milestones: 2 } });
  ev(3400, 'milestone_done', { project: 'demo-p3', payload: { title: '分析報告' } });
  ev(3395, 'project_status_changed', { project: 'demo-p3', payload: { status: 'done', reason: '所有里程碑完成' } });
  ev(2900, 'project_created', { project: 'demo-p1', payload: { name: 'Habitly — 習慣追蹤 SaaS' } });
  ev(2850, 'plan_created', { project: 'demo-p1', role: 'pm', payload: { pipeline: 'P1', milestones: 5 } });
  ev(2840, 'decision_resolved', { project: 'demo-p1', payload: { approve: true, kind: 'plan_approval' } });
  ev(2830, 'milestone_activated', { project: 'demo-p1', payload: { title: '資料模型與 Auth' } });
  ev(2790, 'session_started', { task: 'demo-t111', project: 'demo-p1', role: 'coder', payload: { model: 'sonnet' } });
  ev(2770, 'qa_verdict', { task: 'demo-t111', project: 'demo-p1', role: 'qa', payload: { verdict: 'pass', reason: 'RLS 測試 12 條全過' } });
  ev(2510, 'session_started', { task: 'demo-t121', project: 'demo-p1', role: 'coder', payload: { model: 'sonnet' } });
  ev(2480, 'qa_verdict', { task: 'demo-t121', project: 'demo-p1', role: 'qa', payload: { verdict: 'fail', reason: '重複打卡會 +2,冪等沒做對,退回' } });
  ev(2478, 'task_status_changed', { task: 'demo-t121', project: 'demo-p1', payload: { to: 'rejected', reason: 'QA 退件' } });
  ev(2440, 'agent_said', { task: 'demo-t121', project: 'demo-p1', role: 'coder', payload: { text: '收到退件,冪等改用 (habit_id, local_date) 唯一鍵重做,補上並發測試。' } });
  ev(2400, 'qa_verdict', { task: 'demo-t121', project: 'demo-p1', role: 'qa', payload: { verdict: 'pass', reason: '冪等修正確認,並發 50 連打不重計' } });
  ev(1950, 'milestone_done', { project: 'demo-p1', payload: { title: '提醒與 Streak 計算' } });
  ev(1600, 'project_created', { project: 'demo-p2', payload: { name: '內部週報自動化' } });
  ev(1450, 'session_started', { task: 'demo-t211', project: 'demo-p2', role: 'coder', payload: { model: 'sonnet' } });
  ev(1385, 'qa_verdict', { task: 'demo-t211', project: 'demo-p2', role: 'qa', payload: { verdict: 'pass', reason: '空週輸出合理,--week 回溯正確' } });
  ev(900, 'milestone_activated', { project: 'demo-p1', payload: { title: '統計儀表板' } });
  ev(890, 'session_started', { task: 'demo-t141', project: 'demo-p1', role: 'designer', payload: { model: 'sonnet' } });
  ev(870, 'agent_said', { task: 'demo-t141', project: 'demo-p1', role: 'designer', payload: { text: '圖表空狀態我做了插畫版,比灰字好看多了,截圖在產出裡。' } });
  ev(858, 'qa_verdict', { task: 'demo-t141', project: 'demo-p1', role: 'qa', payload: { verdict: 'pass', reason: '四種狀態齊全,深色模式對比 4.6:1' } });
  ev(300, 'project_created', { project: 'demo-p4', payload: { name: 'Pomodoro 行動 App MVP' } });
  ev(125, 'plan_created', { project: 'demo-p4', role: 'pm', payload: { pipeline: 'P1', milestones: 3 } });
  ev(120, 'project_status_changed', { project: 'demo-p4', payload: { status: 'awaiting_plan_approval', reason: 'L0:計畫待老闆簽核' } });
  ev(45, 'milestone_done', { project: 'demo-p2', payload: { title: '週報生成 CLI' } });
  ev(44, 'project_status_changed', { project: 'demo-p2', payload: { status: 'awaiting_approval', reason: 'L0:等老闆驗收里程碑「週報生成 CLI」' } });
  ev(18, 'session_started', { task: 'demo-t142', run: 'demo-r-live', project: 'demo-p1', role: 'coder', payload: { model: 'sonnet' } });
  ev(6, 'message_sent', { task: 'demo-t142', role: 'coder', payload: { to: 'boss', channel: 'dm', preview: '聚合查詢寫完了,正在打一年份假資料測效能。' } });
  ev(0.2, 'agent_said', { task: 'demo-t142', project: 'demo-p1', role: 'coder', payload: { text: '索引加上去了,聚合查詢 38ms,低於 50ms 驗收線,準備送驗。' } });
}

main();
