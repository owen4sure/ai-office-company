/**
 * Phase 3 live acceptance (~US$0.3, all-haiku):
 * Boss throws a goal at the company. PM 沛沛 REALLY plans it (PRD + milestones
 * + tasks), the plan auto-activates (L1), workers execute, QA gates each task,
 * and the project must reach 'done' with a real artifact in the workdir.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 8895;
const BASE = `http://127.0.0.1:${PORT}`;
const engineDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const workDir = mkdtempSync(join(tmpdir(), 'ai-office-live3-'));
const dbPath = join(workDir, 'office.db');
const projectDir = join(workDir, 'project');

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
  try {
    const portBusy = await fetch(`${BASE}/health`).then(() => true).catch(() => false);
    if (portBusy) throw new Error(`port ${PORT} already in use — kill the orphan first`);

    console.log('1) starting engine...');
    engine = startEngine();
    await waitHealthy();

    // Cost control for the live test: everyone runs on haiku in this throwaway db.
    execFileSync('sqlite3', [dbPath, "UPDATE agents SET model='haiku'"]);

    console.log('2) boss throws a goal — PM must plan it for real...');
    const res = await fetch(`${BASE}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '名言小站',
        goal: '建立一個超小的靜態頁面:專案目錄裡一個 index.html,置中顯示一句中文名言,有基本樣式。就這樣,不要多做。',
        trustLevel: 'L1',
        priority: 1,
        workdir: projectDir,
      }),
    });
    if (res.status !== 201) throw new Error(`create project failed: ${res.status}`);
    const { project } = (await res.json()) as { project: { id: string } };

    console.log('3) waiting: plan → execute → QA → project done (may take minutes)...');
    const deadline = Date.now() + 600_000;
    let status = '';
    while (Date.now() < deadline) {
      const detail = (await (await fetch(`${BASE}/projects/${project.id}`)).json()) as {
        project: { status: string; prd: string | null };
        milestones: Array<{ status: string; title: string }>;
        tasks: Array<{ status: string; title: string; assignee_role: string }>;
      };
      status = detail.project.status;
      if (['done', 'blocked', 'cancelled'].includes(status)) {
        if (status !== 'done') {
          console.error('milestones:', JSON.stringify(detail.milestones));
          console.error('tasks:', JSON.stringify(detail.tasks.map((t) => ({ t: t.title, s: t.status }))));
          throw new Error(`project ended as '${status}'`);
        }
        if (!detail.project.prd || detail.project.prd.length < 20) {
          throw new Error('PRD missing or too thin — PM did not really plan');
        }
        console.log(`   ✓ PRD written (${detail.project.prd.length} chars), milestones: ${detail.milestones.length}, tasks: ${detail.tasks.length}`);
        break;
      }
      await sleep(2000);
    }
    if (status !== 'done') throw new Error(`timeout, last status '${status}'`);

    console.log('4) verifying real artifact in project workdir...');
    if (!existsSync(join(projectDir, 'index.html'))) {
      throw new Error(`index.html missing; workdir has: ${readdirSync(projectDir).join(', ')}`);
    }

    const health = (await (await fetch(`${BASE}/health`)).json()) as { tasksByStatus: Record<string, number> };
    console.log('   task states:', JSON.stringify(health.tasksByStatus));

    console.log('\nACCEPT-LIVE3: PASS — goal in, PM planned, company executed, project done.');
  } finally {
    engine?.kill('SIGTERM');
    await sleep(800);
    engine?.kill('SIGKILL');
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\nACCEPT-LIVE3: FAIL —', err instanceof Error ? err.message : err);
  process.exit(1);
});
