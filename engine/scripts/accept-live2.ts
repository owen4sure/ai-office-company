/**
 * Phase 2 live acceptance (real tokens, ~US$0.15):
 * 1) A real coder task must pass through a REAL QA gate (阿嚴 in a fresh
 *    session inspects the workspace against the acceptance criteria).
 * 2) A real DM to 阿碼 must produce a real reply message to the boss.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 8894;
const BASE = `http://127.0.0.1:${PORT}`;
const engineDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const workDir = mkdtempSync(join(tmpdir(), 'ai-office-live2-'));

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function startEngine(): ChildProcess {
  return spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: engineDir,
    env: {
      ...process.env,
      AI_OFFICE_DB: join(workDir, 'office.db'),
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

async function waitTask(taskId: string, timeoutMs: number): Promise<{ status: string; events: Array<{ type: string; payload_json: string }> }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const detail = (await (await fetch(`${BASE}/tasks/${taskId}`)).json()) as {
      task: { status: string };
      events: Array<{ type: string; payload_json: string }>;
    };
    if (['done', 'dead_letter', 'cancelled'].includes(detail.task.status)) {
      return { status: detail.task.status, events: detail.events };
    }
    await sleep(1000);
  }
  throw new Error('task did not finish in time');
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

    console.log('2) real task through the REAL QA gate (worker+QA both haiku)...');
    const res = await fetch(`${BASE}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '建立 greeting 檔案',
        description: '在目前工作目錄建立 greeting.txt,內容只有一行:AI Office QA approved',
        acceptance: 'greeting.txt 存在,內容恰好是一行 "AI Office QA approved"',
        assigneeRole: 'coder',
        payload: { model: 'haiku', reviewModel: 'haiku', maxTurns: 8, maxWallclockMs: 180_000 },
      }),
    });
    if (res.status !== 201) throw new Error(`create failed: ${res.status}`);
    taskId = ((await res.json()) as { task: { id: string } }).task.id;

    const result = await waitTask(taskId, 300_000);
    if (result.status !== 'done') throw new Error(`expected done, got '${result.status}'`);

    const artifact = join(homedir(), '.ai-office', 'workspaces', taskId, 'greeting.txt');
    if (!existsSync(artifact)) throw new Error(`missing artifact: ${artifact}`);

    const types = result.events.map((e) => e.type);
    if (!types.includes('qa_started')) throw new Error('QA gate never ran (no qa_started)');
    const verdictEvent = result.events.find((e) => e.type === 'qa_verdict');
    if (!verdictEvent) throw new Error('no qa_verdict event');
    const verdict = JSON.parse(verdictEvent.payload_json) as { verdict: string; fake?: boolean };
    if (verdict.fake) throw new Error('QA verdict came from the fake reviewer!');
    if (verdict.verdict !== 'pass') throw new Error(`QA did not pass: ${verdictEvent.payload_json}`);
    console.log('   ✓ real QA verdict:', verdictEvent.payload_json.slice(0, 160));

    console.log('3) real DM to 阿碼...');
    const dmRes = await fetch(`${BASE}/dm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toRole: 'coder',
        content: '用一句話跟我介紹你自己,展現你的個性。',
        payload: { model: 'haiku' },
      }),
    });
    if (dmRes.status !== 201) throw new Error(`dm failed: ${dmRes.status}`);
    const dmTaskId = ((await dmRes.json()) as { taskId: string }).taskId;
    await waitTask(dmTaskId, 180_000);

    const dm = (await (await fetch(`${BASE}/dm?role=coder`)).json()) as {
      messages: Array<{ from_role: string; content: string }>;
    };
    const reply = dm.messages.find((m) => m.from_role === 'coder');
    if (!reply || reply.content.length < 5) throw new Error('no real DM reply from coder');
    console.log('   ✓ 阿碼回覆:', reply.content.slice(0, 120));

    console.log('\nACCEPT-LIVE2: PASS — real QA gate + real DM both work.');
  } finally {
    engine?.kill('SIGTERM');
    await sleep(800);
    engine?.kill('SIGKILL');
    rmSync(workDir, { recursive: true, force: true });
    if (taskId) {
      rmSync(join(homedir(), '.ai-office', 'workspaces', taskId), { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error('\nACCEPT-LIVE2: FAIL —', err instanceof Error ? err.message : err);
  process.exit(1);
});
