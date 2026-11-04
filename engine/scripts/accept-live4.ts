/**
 * Phase 5 live acceptance (~US$0.1):
 * 1) Seed a coder memory → dispatch a REAL related task → the run must emit
 *    memory_injected (retrieval works end-to-end in a live session).
 * 2) After the task passes QA, lesson extraction runs (best-effort check:
 *    小記 may legitimately decide there is nothing worth keeping).
 */
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 8896;
const BASE = `http://127.0.0.1:${PORT}`;
const engineDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const workDir = mkdtempSync(join(tmpdir(), 'ai-office-live4-'));
const dbPath = join(workDir, 'office.db');

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function startEngine(): ChildProcess {
  return spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: engineDir,
    env: { ...process.env, AI_OFFICE_DB: dbPath, AI_OFFICE_PORT: String(PORT), AI_OFFICE_TICK_MS: '300' },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}

async function waitHealthy(): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(`${BASE}/health`)).ok) return;
    } catch {
      /* not yet */
    }
    await sleep(250);
  }
  throw new Error('engine not healthy');
}

async function main(): Promise<void> {
  let engine: ChildProcess | null = null;
  let taskId = '';
  try {
    const busy = await fetch(`${BASE}/health`).then(() => true).catch(() => false);
    if (busy) throw new Error(`port ${PORT} in use`);

    console.log('1) start engine + seed a coder memory...');
    engine = startEngine();
    await waitHealthy();
    execFileSync('sqlite3', [
      dbPath,
      `INSERT INTO memories (id, owner, tier, content, confidence, status, created_at)
       VALUES ('m-seed', 'coder', 'individual', '寫 hello 類示範檔案時,老闆偏好內容用繁體中文並在結尾加一個表情符號', 0.9, 'active', datetime('now'))`,
    ]);

    console.log('2) dispatch a REAL related task (haiku)...');
    const res = await fetch(`${BASE}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '建立 hello 示範檔案',
        description: '在工作目錄建立 hello.md,寫一句問候。',
        acceptance: 'hello.md 存在且有內容',
        assigneeRole: 'coder',
        payload: { model: 'haiku', reviewModel: 'haiku', maxTurns: 8, maxWallclockMs: 180_000 },
      }),
    });
    taskId = ((await res.json()) as { task: { id: string } }).task.id;

    const deadline = Date.now() + 300_000;
    let status = '';
    while (Date.now() < deadline) {
      const detail = (await (await fetch(`${BASE}/tasks/${taskId}`)).json()) as {
        task: { status: string };
        events: Array<{ type: string }>;
      };
      status = detail.task.status;
      if (['done', 'dead_letter'].includes(status)) break;
      await sleep(1000);
    }
    if (status !== 'done') throw new Error(`expected done, got '${status}'`);

    console.log('3) verify memory_injected event on a live run...');
    const detail = (await (await fetch(`${BASE}/tasks/${taskId}`)).json()) as {
      events: Array<{ type: string }>;
    };
    const types = new Set(detail.events.map((e) => e.type));
    if (!types.has('memory_injected')) throw new Error('memory was NOT injected into the live run');
    console.log('   ✓ 相關記憶注入了真實 session');

    console.log('4) lesson extraction (best-effort, waiting up to 60s)...');
    let extracted = false;
    for (let i = 0; i < 30; i += 1) {
      const out = execFileSync('sqlite3', [dbPath, "SELECT COUNT(*) FROM memories WHERE id != 'm-seed'"]).toString().trim();
      if (Number(out) > 0) {
        extracted = true;
        break;
      }
      await sleep(2000);
    }
    console.log(extracted ? '   ✓ 小記抽出了新教訓' : '   (小記判定沒有值得留的教訓 — 允許)');

    console.log('\nACCEPT-LIVE4: PASS — retrieval injection proven live.');
  } finally {
    engine?.kill('SIGTERM');
    await sleep(800);
    engine?.kill('SIGKILL');
    rmSync(workDir, { recursive: true, force: true });
    if (taskId) rmSync(join(homedir(), '.ai-office', 'workspaces', taskId), { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\nACCEPT-LIVE4: FAIL —', err instanceof Error ? err.message : err);
  process.exit(1);
});
