import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { appendEvent } from '../bus/events.js';
import { nowIso, type Run, type Task } from '../core/types.js';

/**
 * Runner abstraction. Phase 0 ships a fake runner that simulates work so the
 * scheduler/state machine/recovery loop can be proven end to end.
 * Phase 1 replaces this with the Agent SDK runner behind the same interface.
 */
export interface RunOutcome {
  readonly ok: boolean;
  readonly summary: string;
  readonly retryable: boolean;
  /** The worker asked the boss a question mid-task; the item should pause
   *  (blocked, wake_condition='boss_reply') until the boss replies. */
  readonly blockedForBoss?: boolean;
  readonly bossQuestion?: string;
}

export interface Runner {
  execute(db: DatabaseSync, task: Task, run: Run, signal: AbortSignal): Promise<RunOutcome>;
}

export function createRun(db: DatabaseSync, task: Task, model: string | null): Run {
  const run: Run = {
    id: randomUUID(),
    task_id: task.id,
    session_id: null,
    model,
    status: 'running',
    started_at: nowIso(),
    ended_at: null,
    end_reason: null,
    input_tokens: 0,
    output_tokens: 0,
    cost_usd: 0,
  };
  db.prepare(
    `INSERT INTO runs (id, task_id, session_id, model, status, started_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(run.id, run.task_id, run.session_id, run.model, run.status, run.started_at);
  appendEvent(db, { type: 'run_started', taskId: task.id, runId: run.id });
  return run;
}

export function finishRun(
  db: DatabaseSync,
  runId: string,
  status: 'done' | 'failed' | 'interrupted',
  endReason: string,
): void {
  db.prepare(
    'UPDATE runs SET status = ?, ended_at = ?, end_reason = ? WHERE id = ?',
  ).run(status, nowIso(), endReason, runId);
}

interface FakePayload {
  readonly steps?: number;
  readonly stepMs?: number;
  readonly failOnStep?: number;
}

function parseFakePayload(task: Task): Required<FakePayload> {
  let parsed: FakePayload = {};
  try {
    parsed = JSON.parse(task.payload_json) as FakePayload;
  } catch {
    // Malformed payload: fall through to defaults, but leave a trace.
  }
  return {
    steps: Math.min(Math.max(parsed.steps ?? 6, 1), 100),
    stepMs: Math.min(Math.max(parsed.stepMs ?? 500, 10), 60_000),
    failOnStep: parsed.failOnStep ?? 0,
  };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class FakeRunner implements Runner {
  async execute(
    db: DatabaseSync,
    task: Task,
    run: Run,
    signal: AbortSignal,
  ): Promise<RunOutcome> {
    const { steps, stepMs, failOnStep } = parseFakePayload(task);
    for (let step = 1; step <= steps; step += 1) {
      if (signal.aborted) {
        return { ok: false, summary: 'aborted by engine shutdown', retryable: true };
      }
      await sleep(stepMs);
      appendEvent(db, {
        type: 'run_progress',
        taskId: task.id,
        runId: run.id,
        payload: { step, steps },
      });
      if (failOnStep === step) {
        return { ok: false, summary: `simulated failure at step ${step}`, retryable: true };
      }
    }
    return { ok: true, summary: `completed ${steps} steps`, retryable: false };
  }
}
