import { query } from '@anthropic-ai/claude-agent-sdk';
import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { appendEvent } from '../bus/events.js';
import { nowIso, type Task } from '../core/types.js';
import { sanitizedAgentEnv, REVIEW_MAX_BUDGET_USD } from './guardrails.js';
import { buildToolGuardHooks } from './toolGuard.js';
import type { HookCallbackMatcher, HookEvent } from '@anthropic-ai/claude-agent-sdk';

/**
 * Separation of powers, leg two and three (ARCHITECTURE §2):
 * - QA (阿嚴) judges the OUTPUT against the ACCEPTANCE CRITERIA in a fresh,
 *   deliberately information-poor session — it never sees the worker's chat.
 * - After 3 rejections the architect (老石) arbitrates: accept / revise / kill.
 */
export interface QaVerdict {
  readonly verdict: 'pass' | 'reject';
  readonly reason: string;
}

export interface ArbitrationVerdict {
  readonly decision: 'accept' | 'revise' | 'kill';
  readonly instructions: string;
}

export interface Reviewer {
  reviewTask(db: DatabaseSync, task: Task, workspace: string): Promise<QaVerdict>;
  arbitrate(db: DatabaseSync, task: Task, workspace: string): Promise<ArbitrationVerdict>;
}

const QA_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['pass', 'reject'] },
    reason: { type: 'string' },
  },
  required: ['verdict', 'reason'],
} as const;

const ARB_SCHEMA = {
  type: 'object',
  properties: {
    decision: { type: 'string', enum: ['accept', 'revise', 'kill'] },
    instructions: { type: 'string' },
  },
  required: ['decision', 'instructions'],
} as const;

function recordReviewRun(
  db: DatabaseSync,
  task: Task,
  kind: 'qa' | 'arbitration',
  model: string,
): string {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO runs (id, task_id, model, kind, status, started_at) VALUES (?, ?, ?, ?, 'running', ?)`,
  ).run(id, task.id, model, kind, nowIso());
  return id;
}

function closeReviewRun(
  db: DatabaseSync,
  runId: string,
  taskId: string,
  usage: { total_cost_usd: number; usage: { input_tokens: number; output_tokens: number } } | null,
  ok: boolean,
): void {
  db.prepare(
    `UPDATE runs SET status = ?, ended_at = ?, end_reason = ?, input_tokens = ?, output_tokens = ?, cost_usd = ? WHERE id = ?`,
  ).run(
    ok ? 'done' : 'failed',
    nowIso(),
    ok ? 'completed' : 'review_error',
    usage?.usage.input_tokens ?? 0,
    usage?.usage.output_tokens ?? 0,
    usage?.total_cost_usd ?? 0,
    runId,
  );
  if (usage) {
    const run = db.prepare('SELECT model FROM runs WHERE id = ?').get(runId) as { model: string };
    db.prepare(
      `INSERT INTO ledger (ts, run_id, task_id, model, input_tokens, output_tokens, cost_usd)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      nowIso(),
      runId,
      taskId,
      run.model,
      usage.usage.input_tokens,
      usage.usage.output_tokens,
      usage.total_cost_usd,
    );
  }
}

async function runStructured<T>(
  prompt: string,
  systemPrompt: string,
  model: string,
  cwd: string,
  schema: Record<string, unknown>,
  hooks?: Partial<Record<HookEvent, HookCallbackMatcher[]>>,
): Promise<{ output: T; usage: { total_cost_usd: number; usage: { input_tokens: number; output_tokens: number } } } | null> {
  const stream = query({
    prompt,
    options: {
      model,
      cwd,
      maxTurns: 15,
      maxBudgetUsd: REVIEW_MAX_BUDGET_USD,
      env: sanitizedAgentEnv(),
      systemPrompt,
      allowedTools: ['Read', 'Glob', 'Grep', 'Bash'],
      permissionMode: 'dontAsk',
      ...(hooks ? { hooks } : {}),
      outputFormat: { type: 'json_schema', schema },
    },
  });
  for await (const message of stream) {
    if (message.type === 'result') {
      if (message.subtype === 'success' && message.structured_output) {
        return {
          output: message.structured_output as T,
          usage: { total_cost_usd: message.total_cost_usd, usage: message.usage },
        };
      }
      return null;
    }
  }
  return null;
}

export class AgentReviewer implements Reviewer {
  async reviewTask(db: DatabaseSync, task: Task, workspace: string): Promise<QaVerdict> {
    const model = reviewModel(db, task, 'qa');
    const runId = recordReviewRun(db, task, 'qa', model);
    appendEvent(db, { type: 'qa_started', taskId: task.id, runId, agentRole: 'qa' });

    const prompt = [
      '你要驗收一個任務的產出。你只看驗收標準和實際產出,不看施工過程。',
      `任務:${task.title}`,
      `驗收標準:${task.acceptance || '(未寫驗收標準:以任務描述為準)'}`,
      `任務描述:${task.description || '(無)'}`,
      `工作目錄:${workspace}(產出物在這裡,自己檢查:讀檔、跑得動就跑)`,
      '',
      '嚴格判定:驗收標準沒有完整滿足就是 reject,理由要具體到工人知道怎麼修。',
    ].join('\n');

    const result = await runStructured<QaVerdict>(
      prompt,
      '你是 QA 阿嚴:嚴格、不留情面、以退件為榮、只效忠驗收標準。',
      model,
      workspace,
      QA_SCHEMA,
      buildToolGuardHooks(db, task, workspace),
    );
    closeReviewRun(db, runId, task.id, result?.usage ?? null, result !== null);

    if (!result) {
      // A broken QA session must not pass bad work: treat as reject.
      return { verdict: 'reject', reason: 'QA session failed to produce a verdict' };
    }
    appendEvent(db, {
      type: 'qa_verdict',
      taskId: task.id,
      runId,
      agentRole: 'qa',
      payload: { ...result.output },
    });
    return result.output;
  }

  async arbitrate(db: DatabaseSync, task: Task, workspace: string): Promise<ArbitrationVerdict> {
    const model = reviewModel(db, task, 'architect');
    const runId = recordReviewRun(db, task, 'arbitration', model);
    appendEvent(db, { type: 'arbitration_started', taskId: task.id, runId, agentRole: 'architect' });

    const prompt = [
      '一個任務三次被 QA 退件,你來仲裁。可能是產出真的爛,也可能是驗收標準或需求本身有問題。',
      `任務:${task.title}`,
      `描述:${task.description || '(無)'}`,
      `驗收標準:${task.acceptance || '(無)'}`,
      `最後一次退件理由:${task.review_feedback ?? '(無)'}`,
      `工作目錄:${workspace}(自己看產出)`,
      '',
      '決定:accept(產出其實可以,放行)/ revise(改寫任務指示重做,instructions 寫清楚新的做法)/ kill(此路不通,升級給老闆)。',
    ].join('\n');

    const result = await runStructured<ArbitrationVerdict>(
      prompt,
      '你是架構師老石:話少、一句定生死、反過度工程。',
      model,
      workspace,
      ARB_SCHEMA,
      buildToolGuardHooks(db, task, workspace),
    );
    closeReviewRun(db, runId, task.id, result?.usage ?? null, result !== null);

    if (!result) {
      return { decision: 'kill', instructions: 'arbitration session failed — escalate to boss' };
    }
    appendEvent(db, {
      type: 'arbitration_verdict',
      taskId: task.id,
      runId,
      agentRole: 'architect',
      payload: { ...result.output },
    });
    return result.output;
  }
}

/** Deterministic reviewer for tests/acceptance: verdicts scripted in payload.
 *  qaScript[i] is consumed on the task's i-th QA visit, counted by prior
 *  qa_verdict events (monotonic — unlike qa_rejections, which arbitration
 *  resets and would loop the script forever). */
export class FakeReviewer implements Reviewer {
  async reviewTask(db: DatabaseSync, task: Task): Promise<QaVerdict> {
    const payload = parse(task);
    const script = payload.qaScript ?? [];
    const visits = db
      .prepare("SELECT COUNT(*) AS n FROM events WHERE task_id = ? AND type = 'qa_verdict'")
      .get(task.id) as { n: number };
    const verdict = script[visits.n] ?? 'pass';
    appendEvent(db, {
      type: 'qa_verdict',
      taskId: task.id,
      agentRole: 'qa',
      payload: { verdict, reason: 'scripted', fake: true },
    });
    return { verdict: verdict as 'pass' | 'reject', reason: `scripted ${verdict}` };
  }

  async arbitrate(db: DatabaseSync, task: Task): Promise<ArbitrationVerdict> {
    const payload = parse(task);
    const decision = (payload.arbDecision ?? 'kill') as ArbitrationVerdict['decision'];
    appendEvent(db, {
      type: 'arbitration_verdict',
      taskId: task.id,
      agentRole: 'architect',
      payload: { decision, fake: true },
    });
    return { decision, instructions: payload.arbInstructions ?? 'scripted' };
  }
}

interface ReviewPayload {
  readonly qaScript?: string[];
  readonly arbDecision?: string;
  readonly arbInstructions?: string;
  readonly reviewModel?: string;
}

function parse(task: Task): ReviewPayload {
  try {
    return JSON.parse(task.payload_json) as ReviewPayload;
  } catch {
    return {};
  }
}

function reviewModel(db: DatabaseSync, task: Task, role: 'qa' | 'architect'): string {
  const payload = parse(task);
  if (payload.reviewModel) return payload.reviewModel;
  const row = db.prepare('SELECT model FROM agents WHERE role = ?').get(role) as
    | { model: string }
    | undefined;
  return row?.model ?? 'sonnet';
}

export class DispatchingReviewer implements Reviewer {
  private readonly fake = new FakeReviewer();
  private readonly agent = new AgentReviewer();

  reviewTask(db: DatabaseSync, task: Task, workspace: string): Promise<QaVerdict> {
    return this.pick(task).reviewTask(db, task, workspace);
  }

  arbitrate(db: DatabaseSync, task: Task, workspace: string): Promise<ArbitrationVerdict> {
    return this.pick(task).arbitrate(db, task, workspace);
  }

  private pick(task: Task): Reviewer {
    try {
      const payload = JSON.parse(task.payload_json) as { runner?: string };
      if (payload.runner === 'fake') return this.fake;
    } catch {
      /* default to real */
    }
    return this.agent;
  }
}
