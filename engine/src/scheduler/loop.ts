import type { DatabaseSync } from 'node:sqlite';
import { appendEvent } from '../bus/events.js';
import { bumpRetry, transition } from '../core/stateMachine.js';
import { createRun, finishRun, type Runner } from '../runtime/runner.js';
import type { Reviewer } from '../runtime/reviewRunner.js';
import { insertPlan, type Planner } from '../runtime/plannerRunner.js';
import { processReview } from './reviewFlow.js';
import { fetchClaimCandidates, pickNextTask } from './claim.js';
import { setProjectStatus, tickProjects } from './projectFlow.js';
import { notifyTelegram } from '../observability/telegram.js';
import { randomUUID } from 'node:crypto';
import { nowIso, type Project, type Task } from '../core/types.js';

/**
 * The company's heartbeat. Each tick claims queued tasks (worker runs) and
 * review tasks (QA gate / arbitration), up to the concurrency cap.
 */
export interface SchedulerOptions {
  readonly maxConcurrent: number;
  readonly tickMs: number;
  readonly starvationMs?: number;
}

export class Scheduler {
  private readonly inFlight = new Map<string, Promise<void>>();
  /** taskId -> projectId, for the one-work-run-per-project rule. */
  private readonly inFlightProjects = new Map<string, string>();
  private readonly planningAttempts = new Map<string, number>();
  private readonly abort = new AbortController();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: DatabaseSync,
    private readonly runner: Runner,
    private readonly reviewer: Reviewer,
    private readonly planner: Planner | null,
    private readonly opts: SchedulerOptions,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.opts.tickMs);
    appendEvent(this.db, { type: 'scheduler_started', payload: { ...this.opts } });
  }

  /** Stop claiming new work and signal in-flight runs to abort. */
  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.abort.abort();
    await Promise.allSettled([...this.inFlight.values()]);
  }

  get inFlightCount(): number {
    return this.inFlight.size;
  }

  private tick(): void {
    // The whole tick is guarded: this runs inside setInterval, so any
    // uncaught throw here (e.g. a transient SQLITE_BUSY on a claim query)
    // would escape the interval callback and silently kill the heartbeat —
    // the company would stop taking work with no error and no restart.
    // Swallow-and-log keeps the next tick coming; DB state is the source of
    // truth, so a skipped tick just retries a second later.
    try {
      // Advance project machinery first (activation, sequencing, completion).
      try {
        tickProjects(this.db);
      } catch (err) {
        console.error('[scheduler] projectFlow error:', err);
      }
      this.claimInterview();
      this.claimPlanning();

      let capacity = this.opts.maxConcurrent - this.inFlight.size;

      // Reviews first: they unblock done/rework and are cheaper than new work.
      while (capacity > 0) {
        const reviewTask = this.claimReview();
        if (!reviewTask) break;
        // Track with the project id so QA reading the workdir blocks the next
        // worker of the same project (one toucher per workdir, worker OR QA).
        this.track(reviewTask.id, reviewTask.project_id, () =>
          processReview(this.db, reviewTask.id, this.reviewer),
        );
        capacity -= 1;
      }

      while (capacity > 0) {
        const task = this.claimNext();
        if (!task) break;
        this.track(task.id, task.project_id, () => this.executeTask(task));
        capacity -= 1;
      }
    } catch (err) {
      console.error('[scheduler] tick error (heartbeat continues):', err);
    }
  }

  private track(taskId: string, projectId: string | null, work: () => Promise<void>): void {
    if (projectId) this.inFlightProjects.set(taskId, projectId);
    const promise = work()
      .catch((err) => {
        console.error(`[scheduler] unexpected error on task ${taskId}:`, err);
      })
      .finally(() => {
        this.inFlight.delete(taskId);
        this.inFlightProjects.delete(taskId);
      });
    this.inFlight.set(taskId, promise);
  }

  private claimNext(): Task | null {
    const candidates = fetchClaimCandidates(this.db);
    const busy = new Set(this.inFlightProjects.values());
    const picked = pickNextTask(candidates, busy, Date.now(), this.opts.starvationMs);
    if (!picked) return null;
    try {
      return transition(this.db, picked.id, 'running', { reason: 'claimed by scheduler' });
    } catch {
      // Another claim won the race (future multi-process case); skip this tick.
      return null;
    }
  }

  /** Projects in 'interviewing' get a PM requirements-interview session:
   *  the PM asks the boss clarifying questions until a sign-off-ready spec. */
  private claimInterview(): void {
    if (!this.planner) return;
    if (this.inFlight.size >= this.opts.maxConcurrent) return;
    const projects = this.db
      .prepare("SELECT * FROM projects WHERE status = 'interviewing' LIMIT 5")
      .all() as unknown as Project[];
    for (const project of projects) {
      const key = `interview:${project.id}`;
      if (this.inFlight.has(key)) continue;
      this.track(key, null, () => this.runInterview(project));
      break;
    }
  }

  private async runInterview(project: Project): Promise<void> {
    if (!this.planner) return;
    const MAX_ROUNDS = 3;
    let rounds: Array<{ questions: string[]; answers: string[] | null }> = [];
    try {
      rounds = JSON.parse(project.interview_json) as typeof rounds;
    } catch {
      rounds = [];
    }
    const mustFinalize = rounds.length >= MAX_ROUNDS;

    const result = await this.planner.interview(this.db, project, mustFinalize);
    if (this.abort.signal.aborted) return;

    if (!result) {
      const attempts = (this.planningAttempts.get(`iv:${project.id}`) ?? 0) + 1;
      this.planningAttempts.set(`iv:${project.id}`, attempts);
      if (attempts >= 2) {
        setProjectStatus(this.db, project.id, 'blocked', 'PM 訪談兩次失敗,等老闆處置');
        this.insertDecision(project.id, 'planning_failed', `【${project.name}】需求訪談失敗`, 'PM 兩次都沒能問出/整理出規格,請補充目標或取消專案。');
      }
      return;
    }

    // Ask another round — only if the PM wants to and we're not at the cap.
    if (result.decision === 'ask' && !mustFinalize && result.questions.length > 0) {
      rounds.push({ questions: result.questions.slice(0, 5), answers: null });
      this.db.prepare('UPDATE projects SET interview_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(rounds),
        nowIso(),
        project.id,
      );
      this.insertDecision(
        project.id,
        'requirements_questions',
        `【${project.name}】PM 想跟你確認需求`,
        result.questions.map((q, i) => `${i + 1}. ${q}`).join('\n'),
      );
      setProjectStatus(this.db, project.id, 'awaiting_answers', 'PM 提出需求問題,等老闆回答');
      void notifyTelegram(`🔔 AI Office:【${project.name}】PM 想跟你確認需求(${result.questions.length} 個問題),去 dashboard 回答一下。`);
      return;
    }

    // Produce the spec (either the PM is ready, or we hit the round cap).
    const spec = result.spec.trim() || `## 目標\n${project.goal}\n\n## 關鍵限制與假設\n(PM 未能進一步釐清,以原始目標為準)`;
    this.db.prepare('UPDATE projects SET spec = ?, updated_at = ? WHERE id = ?').run(spec, nowIso(), project.id);
    this.insertDecision(
      project.id,
      'spec_approval',
      `【${project.name}】需求規格待你簽核`,
      `${spec.slice(0, 4000)}\n\n——簽核後 PM 才會據此規劃並開工。`,
    );
    setProjectStatus(this.db, project.id, 'awaiting_spec_approval', 'PM 產出規格,等老闆簽核');
    void notifyTelegram(`🔔 AI Office:【${project.name}】需求規格好了,等你簽核才開工。`);
  }

  private insertDecision(projectId: string, kind: string, title: string, body: string): void {
    this.db.prepare(
      `INSERT INTO decisions (id, ts, kind, title, body, status, project_id)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(randomUUID(), nowIso(), kind, title, body, projectId);
  }

  /** Projects in 'planning' get a PM planning session (tracked like a task). */
  private claimPlanning(): void {
    if (!this.planner) return;
    if (this.inFlight.size >= this.opts.maxConcurrent) return;
    const projects = this.db
      .prepare("SELECT * FROM projects WHERE status = 'planning' LIMIT 5")
      .all() as unknown as Project[];
    for (const project of projects) {
      const key = `plan:${project.id}`;
      if (this.inFlight.has(key)) continue;
      this.track(key, null, () => this.runPlanning(project));
      break; // one planning session per tick is plenty
    }
  }

  private async runPlanning(project: Project): Promise<void> {
    if (!this.planner) return;
    // Idempotency: a crash between insertPlan and the status flip must not
    // re-plan on reboot — if milestones already exist, just finish the flip.
    const existing = this.db
      .prepare('SELECT COUNT(*) AS n FROM milestones WHERE project_id = ?')
      .get(project.id) as { n: number };
    if (existing.n > 0) {
      setProjectStatus(this.db, project.id, project.trust_level === 'L0' ? 'awaiting_plan_approval' : 'active', '恢復:計畫已存在,補完狀態');
      return;
    }
    const plan = await this.planner.plan(this.db, project);
    if (this.abort.signal.aborted) return;

    if (!plan || plan.milestones.length === 0) {
      const attempts = (this.planningAttempts.get(project.id) ?? 0) + 1;
      this.planningAttempts.set(project.id, attempts);
      if (attempts >= 2) {
        setProjectStatus(this.db, project.id, 'blocked', 'PM 規劃兩次失敗,等老闆處置');
        this.db.prepare(
          `INSERT INTO decisions (id, ts, kind, title, body, status, project_id)
           VALUES (?, ?, 'planning_failed', ?, ?, 'pending', ?)`,
        ).run(
          randomUUID(),
          nowIso(),
          `【${project.name}】規劃失敗`,
          'PM 兩次都沒能產出可用計畫,需要你補充目標描述或取消專案。',
          project.id,
        );
      }
      return;
    }

    insertPlan(this.db, project, plan);
    if (project.trust_level === 'L0') {
      this.db.prepare(
        `INSERT INTO decisions (id, ts, kind, title, body, status, project_id)
         VALUES (?, ?, 'plan_approval', ?, ?, 'pending', ?)`,
      ).run(
        randomUUID(),
        nowIso(),
        `【${project.name}】計畫待簽核`,
        `${plan.prd.slice(0, 1500)}\n\n里程碑 ${plan.milestones.length} 個。核准後開工(L0 陪跑檔位)。`,
        project.id,
      );
      setProjectStatus(this.db, project.id, 'awaiting_plan_approval', 'L0:PRD 待老闆簽核');
    } else {
      setProjectStatus(this.db, project.id, 'active', '計畫完成,自動開工');
    }
  }

  /** Review tasks stay in 'review' while QA runs; the inFlight map is the
   *  claim (single-process engine). Crash mid-QA: run marked interrupted at
   *  boot, task still 'review' → re-claimed next tick. */
  private claimReview(): Task | null {
    const rows = this.db
      .prepare(
        `SELECT * FROM tasks WHERE status = 'review'
         ORDER BY priority ASC, updated_at ASC LIMIT 10`,
      )
      .all() as unknown as Task[];
    return rows.find((t) => !this.inFlight.has(t.id)) ?? null;
  }

  private async executeTask(task: Task): Promise<void> {
    const run = createRun(this.db, task, null);
    const outcome = await this.runner.execute(this.db, task, run, this.abort.signal);

    if (this.abort.signal.aborted) {
      // Shutdown path: leave run as 'running' so boot-time recovery handles it
      // exactly like a crash. One recovery path, not two.
      return;
    }

    if (outcome.blockedForBoss) {
      // The worker asked the boss a question — pause here until a reply wakes
      // it (board.ts requeues on the boss's comment). Not a failure.
      finishRun(this.db, run.id, 'done', 'asked boss');
      transition(this.db, task.id, 'blocked', {
        reason: 'asked boss',
        blockedReason: outcome.bossQuestion ?? '等老闆回覆',
        wakeCondition: 'boss_reply',
      });
      return;
    }

    if (outcome.ok) {
      finishRun(this.db, run.id, 'done', 'completed');
      // Hand off to the QA gate; a later tick picks it up from 'review'.
      transition(this.db, task.id, 'review', { resultSummary: outcome.summary });
      return;
    }

    finishRun(this.db, run.id, 'failed', outcome.summary);
    transition(this.db, task.id, 'failed', { reason: outcome.summary });
    if (!outcome.retryable) {
      transition(this.db, task.id, 'dead_letter', { reason: 'non-retryable failure' });
      return;
    }
    const retries = bumpRetry(this.db, task.id);
    const fresh = this.db.prepare('SELECT max_retries FROM tasks WHERE id = ?').get(task.id) as
      | { max_retries: number }
      | undefined;
    if (fresh && retries <= fresh.max_retries) {
      transition(this.db, task.id, 'queued', { reason: `retry ${retries}/${fresh.max_retries}` });
    } else {
      transition(this.db, task.id, 'dead_letter', { reason: 'retries exhausted' });
    }
  }
}
