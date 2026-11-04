import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db/connection.js';
import { Scheduler } from '../src/scheduler/loop.js';
import { FakeReviewer } from '../src/runtime/reviewRunner.js';
import type { Planner, ProjectPlan, InterviewResult } from '../src/runtime/plannerRunner.js';
import { FakeRunner } from '../src/runtime/runner.js';
import { getProject } from '../src/scheduler/projectFlow.js';
import { answerQuestions, resolveDecision } from '../src/api/projects.js';
import { nowIso, type Project } from '../src/core/types.js';

function makeDb() {
  return openDb(':memory:');
}

function insertInterviewingProject(db: ReturnType<typeof makeDb>, trust = 'L1'): string {
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO projects (id, name, goal, pipeline, priority, trust_level, status, workdir, interview_json, created_at, updated_at)
     VALUES (?, '排班小工具', '幫店家做一個排班工具', 'P3', 2, ?, 'interviewing', '/tmp/x', '[]', ?, ?)`,
  ).run(id, trust, ts, ts);
  return id;
}

const waitFor = async (predicate: () => boolean, timeoutMs = 10_000): Promise<void> => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 30));
  }
};

/** Stub PM: asks once, then (after the boss answers) produces a spec; plans a
 *  minimal plan from that spec. No real Agent SDK, no tokens. */
class StubPM implements Planner {
  interviewCalls = 0;
  lastSpecSeen: string | null = null;
  async interview(
    _db: ReturnType<typeof makeDb>,
    project: Project,
    _mustFinalize: boolean,
  ): Promise<InterviewResult | null> {
    this.interviewCalls += 1;
    if (this.interviewCalls === 1) {
      return { decision: 'ask', questions: ['給誰用?店長還是員工?', '要不要考勤打卡?'], spec: '' };
    }
    return { decision: 'spec', questions: [], spec: '## 目標\n給店長排班\n## 成功與驗收標準\n能拖拉排班並匯出' };
  }
  async plan(_db: ReturnType<typeof makeDb>, project: Project): Promise<ProjectPlan | null> {
    this.lastSpecSeen = project.spec;
    return {
      pipeline: 'P3',
      prd: 'PRD',
      milestones: [
        { title: '做排班畫面', acceptance: '能拖拉', dependsOn: [], tasks: [{ title: '排班 UI', description: '做拖拉排班', acceptance: '可拖拉', assigneeRole: 'coder' }] },
      ],
    };
  }
}

function pendingDecision(db: ReturnType<typeof makeDb>, projectId: string, kind: string) {
  return db
    .prepare("SELECT * FROM decisions WHERE project_id = ? AND kind = ? AND status = 'pending'")
    .get(projectId, kind) as { id: string } | undefined;
}

test('requirements interview → answer → spec sign-off → plan (mandatory gate)', async () => {
  const db = makeDb();
  const id = insertInterviewingProject(db);
  const pm = new StubPM();
  const scheduler = new Scheduler(db, new FakeRunner(), new FakeReviewer(), pm, { maxConcurrent: 1, tickMs: 25 });
  scheduler.start();

  try {
    // 1) PM asks questions → project waits for the boss to answer.
    await waitFor(() => getProject(db, id)?.status === 'awaiting_answers');
    assert.ok(pendingDecision(db, id, 'requirements_questions'), 'a questions decision should be in the inbox');
    const afterAsk = getProject(db, id)!;
    const rounds = JSON.parse(afterAsk.interview_json) as Array<{ questions: string[]; answers: string[] | null }>;
    assert.equal(rounds.length, 1);
    assert.equal(rounds[0]!.answers, null);

    // 2) Boss answers → project re-enters interviewing.
    let ok: unknown = null;
    answerQuestions(db, id, { answers: ['店長用', '不用打卡'] }, (_s, p) => (ok = p));
    assert.equal((ok as { ok?: boolean }).ok, true);
    assert.equal(getProject(db, id)?.status, 'interviewing');
    assert.equal(pendingDecision(db, id, 'requirements_questions'), undefined, 'questions decision should be closed');

    // 3) PM now produces a spec → waits for sign-off. No plan yet.
    await waitFor(() => getProject(db, id)?.status === 'awaiting_spec_approval');
    const withSpec = getProject(db, id)!;
    assert.match(withSpec.spec ?? '', /排班/);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM milestones WHERE project_id = ?').get(id).n, 0);
    const specDecision = pendingDecision(db, id, 'spec_approval');
    assert.ok(specDecision, 'a spec-approval decision should be in the inbox');

    // 4) Boss signs off the spec → planning runs FROM the spec → active.
    resolveDecision(db, specDecision!.id, { approve: true }, () => {});
    await waitFor(() => getProject(db, id)?.status === 'active');
    assert.match(pm.lastSpecSeen ?? '', /排班/, 'the planner must have seen the signed-off spec');
    const nTasks = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE project_id = ?').get(id).n;
    assert.ok(nTasks >= 1, 'plan produced tasks');
    assert.equal(pm.interviewCalls, 2, 'exactly two interview rounds');
  } finally {
    await scheduler.stop();
  }
});

test('rejecting the spec sends the project back to interviewing with feedback', () => {
  const db = makeDb();
  const id = insertInterviewingProject(db);
  // Put it straight into awaiting_spec_approval with a spec + decision.
  db.prepare("UPDATE projects SET status = 'awaiting_spec_approval', spec = '舊規格' WHERE id = ?").run(id);
  db.prepare(
    "INSERT INTO decisions (id, ts, kind, title, body, status, project_id) VALUES (?, ?, 'spec_approval', 't', 'b', 'pending', ?)",
  ).run(randomUUID(), nowIso(), id);
  const dec = pendingDecision(db, id, 'spec_approval')!;

  resolveDecision(db, dec.id, { approve: false, note: '範圍太大,先只做排班' }, () => {});

  assert.equal(getProject(db, id)?.status, 'interviewing');
  const rounds = JSON.parse(getProject(db, id)!.interview_json) as Array<{ answers: string[] | null }>;
  assert.match(rounds[rounds.length - 1]!.answers?.[0] ?? '', /範圍太大/);
});
