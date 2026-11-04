/**
 * Phase 0 acceptance test (see ARCHITECTURE_V2.md §10):
 * enqueue a task → SIGKILL the engine mid-run → restart → the task must
 * finish on its own, with the interruption visible in the event stream.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 8891;
const BASE = `http://127.0.0.1:${PORT}`;
const engineDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const workDir = mkdtempSync(join(tmpdir(), 'ai-office-accept-'));
const dbPath = join(workDir, 'office.db');

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function startEngine(): ChildProcess {
  // Single process (no npx wrapper): SIGKILL must kill the engine itself,
  // otherwise an orphaned child keeps running and fakes the recovery result.
  return spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: engineDir,
    env: {
      ...process.env,
      AI_OFFICE_DB: dbPath,
      AI_OFFICE_PORT: String(PORT),
      AI_OFFICE_TICK_MS: '200',
    },
    stdio: 'ignore',
    detached: false,
  });
}

async function waitHealthy(timeoutMs = 15_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch {
      // engine not up yet
    }
    await sleep(200);
  }
  throw new Error('engine did not become healthy in time');
}

async function getTask(id: string): Promise<{ task: { status: string }; events: Array<{ type: string }> }> {
  const res = await fetch(`${BASE}/tasks/${id}`);
  if (!res.ok) throw new Error(`GET /tasks/${id} -> ${res.status}`);
  return (await res.json()) as { task: { status: string }; events: Array<{ type: string }> };
}

async function main(): Promise<void> {
  let engine: ChildProcess | null = null;
  try {
    // Pre-flight: the port must be free, otherwise we'd talk to an orphan
    // engine from a previous run and the whole test would be a lie.
    const portBusy = await fetch(`${BASE}/health`).then(() => true).catch(() => false);
    if (portBusy) throw new Error(`port ${PORT} already in use — kill the orphan first`);

    console.log('1) starting engine...');
    engine = startEngine();
    await waitHealthy();

    console.log('2) enqueue a slow task (~8s of fake work)...');
    const created = await fetch(`${BASE}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'acceptance crash-survivor',
        payload: { runner: 'fake', steps: 16, stepMs: 500 },
      }),
    });
    if (created.status !== 201) throw new Error(`create failed: ${created.status}`);
    const { task } = (await created.json()) as { task: { id: string } };

    console.log('3) wait until it is running...');
    const start = Date.now();
    while ((await getTask(task.id)).task.status !== 'running') {
      if (Date.now() - start > 10_000) throw new Error('task never started running');
      await sleep(200);
    }
    await sleep(1200); // let a few progress events land

    console.log('4) SIGKILL the engine mid-run (simulated crash)...');
    engine.kill('SIGKILL');
    await sleep(500);

    console.log('5) restart engine...');
    engine = startEngine();
    await waitHealthy();

    console.log('6) task must finish on its own...');
    const deadline = Date.now() + 30_000;
    let status = '';
    while (Date.now() < deadline) {
      status = (await getTask(task.id)).task.status;
      if (status === 'done') break;
      if (status === 'dead_letter' || status === 'cancelled') break;
      await sleep(500);
    }
    if (status !== 'done') throw new Error(`expected done, got '${status}'`);

    const detail = await getTask(task.id);
    const types = new Set(detail.events.map((e) => e.type));
    const required = ['run_interrupted', 'task_status_changed', 'run_started'];
    for (const t of required) {
      if (!types.has(t)) {
        console.error('event types seen:', [...types].join(', '));
        console.error(
          'runs:',
          JSON.stringify((detail as unknown as { runs?: unknown }).runs ?? 'n/a'),
        );
        throw new Error(`missing event type in stream: ${t}`);
      }
    }

    console.log('\nACCEPT: PASS — task survived a hard crash and completed after restart.');
  } finally {
    engine?.kill('SIGKILL');
    await sleep(300);
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\nACCEPT: FAIL —', err instanceof Error ? err.message : err);
  process.exit(1);
});
