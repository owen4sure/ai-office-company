import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db/connection.js';
import { Scheduler } from '../src/scheduler/loop.js';
import { FakeRunner } from '../src/runtime/runner.js';
import { FakeReviewer } from '../src/runtime/reviewRunner.js';
import { insertPlan, type ProjectPlan } from '../src/runtime/plannerRunner.js';
import { getProject, setProjectStatus } from '../src/scheduler/projectFlow.js';
import { pickNextTask, type ClaimCandidate } from '../src/scheduler/claim.js';
import { nowIso, type Project } from '../src/core/types.js';

function makeDb() {
  return openDb(':memory:');
}

function createProjectRow(
  db: ReturnType<typeof makeDb>,
  opts: { priority?: number; trust?: string; status?: string } = {},
): Project {
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO projects (id, name, goal, pipeline, priority, trust_level, status, created_at, updated_at)
     VALUES (?, 'proj', 'goal', 'P3', ?, ?, ?, ?, ?)`,
  ).run(id, opts.priority ?? 2, opts.trust ?? 'L1', opts.status ?? 'active', ts, ts);
  return getProject(db, id) as Project;
}

const FAKE_TASK = (title: string) => ({
  title,
  description: 'fake work',
  acceptance: 'n/a',
  assigneeRole: 'coder',
});

function twoMilestonePlan(): ProjectPlan {
  return {
    pipeline: 'P3',
    prd: 'tiny prd',
    milestones: [
      { title: 'M1', acceptance: 'a1', dependsOn: [], tasks: [FAKE_TASK('t1'), FAKE_TASK('t2')] },
      { title: 'M2', acceptance: 'a2', dependsOn: [0], tasks: [FAKE_TASK('t3')] },
    ],
  };
}

/** Make every planned task use the fake runner. */
function fakifyTasks(db: ReturnType<typeof makeDb>, projectId: string): void {
  db.prepare(
    `UPDATE tasks SET payload_json = '{"runner":"fake","steps":1,"stepMs":10}' WHERE project_id = ?`,
  ).run(projectId);
}

const waitFor = async (predicate: () => boolean, timeoutMs = 15_000): Promise<void> => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 30));
  }
};

async function withScheduler(
  db: ReturnType<typeof makeDb>,
  fn: () => Promise<void>,
): Promise<void> {
  const scheduler = new Scheduler(db, new FakeRunner(), new FakeReviewer(), null, {
    maxConcurrent: 2,
    tickMs: 25,
  });
  scheduler.start();
  try {
    await fn();
  } finally {
    await scheduler.stop();
  }
}

test('L1 project: milestones run in dependency order to project done', async () => {
  const db = makeDb();
  const project = createProjectRow(db);
  insertPlan(db, project, twoMilestonePlan());
  fakifyTasks(db, project.id);

  await withScheduler(db, () => waitFor(() => getProject(db, project.id)?.status === 'done'));

  const milestones = db
    .prepare('SELECT status FROM milestones WHERE project_id = ?')
    .all(project.id) as Array<{ status: string }>;
  assert.deepEqual(milestones.map((m) => m.status), ['done', 'done']);
  const doneTasks = db
    .prepare("SELECT COUNT(*) AS n FROM tasks WHERE project_id = ? AND status = 'done'")
    .get(project.id) as { n: number };
  assert.equal(doneTasks.n, 3);
});

test('L0 project: pauses for boss approval after first milestone', async () => {
  const db = makeDb();
  const project = createProjectRow(db, { trust: 'L0' });
  insertPlan(db, project, twoMilestonePlan());
  fakifyTasks(db, project.id);

  await withScheduler(db, async () => {
    await waitFor(() => getProject(db, project.id)?.status === 'awaiting_approval');
    // M2 must NOT have started.
    const m2 = db
      .prepare("SELECT status FROM milestones WHERE project_id = ? AND position = 1")
      .get(project.id) as { status: string };
    assert.equal(m2.status, 'pending');
    const decision = db
      .prepare("SELECT * FROM decisions WHERE project_id = ? AND kind = 'milestone_approval' AND status = 'pending'")
      .get(project.id);
    assert.ok(decision, 'a pending milestone_approval decision must exist');

    // Boss approves M1 → M2 runs → L0 requires sign-off on the FINAL milestone too.
    setProjectStatus(db, project.id, 'active', 'test approve M1');
    await waitFor(() => {
      const p = getProject(db, project.id);
      const m2 = db
        .prepare('SELECT status FROM milestones WHERE project_id = ? AND position = 1')
        .get(project.id) as { status: string };
      return p?.status === 'awaiting_approval' && m2.status === 'done';
    });
    // Approve the final milestone → only now does the project complete.
    setProjectStatus(db, project.id, 'active', 'test approve M2');
    await waitFor(() => getProject(db, project.id)?.status === 'done');
  });
});

test('COO picks higher-priority project first', () => {
  const now = Date.now();
  const mk = (id: string, projPrio: number | null, createdAgoMs: number): ClaimCandidate =>
    ({
      id,
      project_id: projPrio === null ? null : `proj-${id}`,
      project_priority: projPrio,
      project_status: projPrio === null ? null : 'active',
      priority: 2,
      created_at: new Date(now - createdAgoMs).toISOString(),
      updated_at: new Date(now - createdAgoMs).toISOString(),
    }) as unknown as ClaimCandidate;

  const picked = pickNextTask([mk('low', 5, 60_000), mk('high', 0, 5_000)], new Set(), now);
  assert.equal(picked?.id, 'high');
});

test('starvation guard beats priority after threshold', () => {
  const now = Date.now();
  const mk = (id: string, projPrio: number, waitedMs: number): ClaimCandidate =>
    ({
      id,
      project_id: `proj-${id}`,
      project_priority: projPrio,
      project_status: 'active',
      priority: 2,
      created_at: new Date(now - waitedMs).toISOString(),
      updated_at: new Date(now - waitedMs).toISOString(),
    }) as unknown as ClaimCandidate;

  const picked = pickNextTask(
    [mk('urgent', 0, 1_000), mk('starved', 9, 120_000)],
    new Set(),
    now,
    60_000,
  );
  assert.equal(picked?.id, 'starved');
});

test('one work run per project: busy project is skipped', () => {
  const now = Date.now();
  const candidate = {
    id: 't',
    project_id: 'busy-proj',
    project_priority: 0,
    project_status: 'active',
    priority: 0,
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
  } as unknown as ClaimCandidate;
  assert.equal(pickNextTask([candidate], new Set(['busy-proj']), now), null);
});

test('tasks of non-active projects are never claimed', () => {
  const now = Date.now();
  const candidate = {
    id: 't',
    project_id: 'p',
    project_priority: 0,
    project_status: 'awaiting_approval',
    priority: 0,
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
  } as unknown as ClaimCandidate;
  assert.equal(pickNextTask([candidate], new Set(), now), null);
});

test('two projects run concurrently but each serialised internally', async () => {
  const db = makeDb();
  const a = createProjectRow(db, { priority: 1 });
  const b = createProjectRow(db, { priority: 3 });
  const plan: ProjectPlan = {
    pipeline: 'P3',
    prd: 'x',
    milestones: [
      { title: 'M', acceptance: 'a', dependsOn: [], tasks: [FAKE_TASK('x1'), FAKE_TASK('x2')] },
    ],
  };
  insertPlan(db, a, plan);
  insertPlan(db, b, plan);
  fakifyTasks(db, a.id);
  fakifyTasks(db, b.id);

  await withScheduler(db, () =>
    waitFor(
      () =>
        getProject(db, a.id)?.status === 'done' && getProject(db, b.id)?.status === 'done',
    ),
  );

  // Within each project, work runs must not overlap (serialised workdir).
  for (const projectId of [a.id, b.id]) {
    const runs = db
      .prepare(
        `SELECT r.started_at, r.ended_at FROM runs r JOIN tasks t ON t.id = r.task_id
         WHERE t.project_id = ? AND r.kind = 'work' ORDER BY r.started_at`,
      )
      .all(projectId) as Array<{ started_at: string; ended_at: string }>;
    for (let i = 1; i < runs.length; i += 1) {
      const prevEnd = runs[i - 1]?.ended_at ?? '';
      const curStart = runs[i]?.started_at ?? '';
      assert.ok(curStart >= prevEnd, `project ${projectId} runs overlapped`);
    }
  }
});
