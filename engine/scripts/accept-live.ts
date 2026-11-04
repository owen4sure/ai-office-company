/**
 * Phase 1 live acceptance: a REAL agent session (haiku, ~1 cent) runs a tiny
 * P3 task end-to-end. Verifies: queued → done through the state machine, the
 * agent actually produced the file, and the ledger recorded real token usage.
 * Uses a throwaway db + workspace; cleans up after itself.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 8892;
const BASE = `http://127.0.0.1:${PORT}`;
const engineDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const workDir = mkdtempSync(join(tmpdir(), 'ai-office-live-'));
const dbPath = join(workDir, 'office.db');

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function startEngine(): ChildProcess {
  return spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: engineDir,
    env: {
      ...process.env,
      AI_OFFICE_DB: dbPath,
      AI_OFFICE_PORT: String(PORT),
      AI_OFFICE_TICK_MS: '300',
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}

async function waitHealthy(timeoutMs = 15_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if ((await fetch(`${BASE}/health`)).ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  throw new Error('engine did not become healthy');
}

async function main(): Promise<void> {
  let engine: ChildProcess | null = null;
  let taskId = '';
  try {
    const portBusy = await fetch(`${BASE}/health`).then(() => true).catch(() => false);
    if (portBusy) throw new Error(`port ${PORT} already in use — kill the orphan first`);

    console.log('1) starting engine...');
    engine = startEngine();
    await waitHealthy();

    console.log('2) dispatching a real P3 task to 阿碼 (haiku)...');
    const res = await fetch(`${BASE}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '寫一個 hello 檔案',
        description: '在目前工作目錄建立 hello.txt,內容只有一行:AI Office lives',
        acceptance: 'hello.txt 存在且內容為 AI Office lives',
        assigneeRole: 'coder',
        payload: { model: 'haiku', maxTurns: 8, maxWallclockMs: 180_000 },
      }),
    });
    if (res.status !== 201) throw new Error(`create failed: ${res.status}`);
    const { task } = (await res.json()) as { task: { id: string } };
    taskId = task.id;

    console.log('3) waiting for the agent to finish (may take a minute)...');
    const deadline = Date.now() + 240_000;
    let status = '';
    while (Date.now() < deadline) {
      const detail = (await (await fetch(`${BASE}/tasks/${taskId}`)).json()) as {
        task: { status: string };
      };
      status = detail.task.status;
      if (['done', 'dead_letter', 'cancelled'].includes(status)) break;
      await sleep(1000);
    }
    if (status !== 'done') throw new Error(`expected done, got '${status}'`);

    console.log('4) verifying the artifact really exists...');
    const artifact = join(homedir(), '.ai-office', 'workspaces', taskId, 'hello.txt');
    if (!existsSync(artifact)) throw new Error(`missing artifact: ${artifact}`);
    const content = readFileSync(artifact, 'utf-8').trim();
    if (!content.includes('AI Office lives')) throw new Error(`wrong content: "${content}"`);

    console.log('5) verifying the ledger recorded real usage...');
    const detail = (await (await fetch(`${BASE}/tasks/${taskId}`)).json()) as {
      runs: Array<{ input_tokens: number; output_tokens: number; cost_usd: number; session_id: string | null }>;
      events: Array<{ type: string }>;
    };
    const run = detail.runs.at(-1);
    if (!run || run.output_tokens <= 0) throw new Error('ledger/run has no token usage');
    if (!run.session_id) throw new Error('run has no session_id');
    const types = new Set(detail.events.map((e) => e.type));
    if (!types.has('session_started')) throw new Error('missing session_started event');
    if (!types.has('tool_used')) throw new Error('missing tool_used event');

    console.log(
      `\nACCEPT-LIVE: PASS — real agent completed the task. tokens in/out: ${run.input_tokens}/${run.output_tokens}, cost: $${run.cost_usd.toFixed(4)}`,
    );
  } finally {
    engine?.kill('SIGTERM');
    await sleep(800);
    engine?.kill('SIGKILL');
    rmSync(workDir, { recursive: true, force: true });
    if (taskId) {
      rmSync(join(homedir(), '.ai-office', 'workspaces', taskId), {
        recursive: true,
        force: true,
      });
    }
  }
}

main().catch((err) => {
  console.error('\nACCEPT-LIVE: FAIL —', err instanceof Error ? err.message : err);
  process.exit(1);
});
