import { query, type Options, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { DatabaseSync } from 'node:sqlite';
import { appendEvent } from '../bus/events.js';
import { nowIso, type Run, type Task } from '../core/types.js';
import { buildSystemPrompt, buildTaskPrompt, type AgentIdentity } from './agentPrompt.js';
import { allowedToolsForRole } from './toolPolicy.js';
import { buildOfficeMcpServer } from './officeTools.js';
import { ensureWorkspace } from './workspace.js';
import { retrieveMemories } from '../memory/store.js';
import { listTaskMessages } from '../bus/messages.js';
import { sanitizedAgentEnv, DEFAULT_MAX_BUDGET_USD } from './guardrails.js';
import { buildToolGuardHooks } from './toolGuard.js';
import type { Runner, RunOutcome } from './runner.js';

/**
 * The real runner: one task = one clean Agent SDK session (ARCHITECTURE §1).
 * Continuity across engine restarts comes from SDK session resume, recorded on
 * the runs table — never from accumulated context.
 */
interface AgentPayload {
  readonly model?: string;
  readonly maxTurns?: number;
  readonly maxWallclockMs?: number;
  readonly maxBudgetUsd?: number;
}

const DEFAULT_MAX_TURNS = 30;
const DEFAULT_WALLCLOCK_MS = 15 * 60 * 1000;
const EVENT_TEXT_LIMIT = 600;

export class AgentRunner implements Runner {
  async execute(
    db: DatabaseSync,
    task: Task,
    run: Run,
    engineSignal: AbortSignal,
  ): Promise<RunOutcome> {
    const payload = parsePayload(task);
    const agent = loadIdentity(db, task.assignee_role ?? 'coder');
    const model = payload.model ?? loadModel(db, agent.role) ?? 'sonnet';
    const cwd = ensureWorkspace(db, task);
    const resumeSessionId = findResumableSession(db, task.id, run.id);

    db.prepare('UPDATE runs SET model = ? WHERE id = ?').run(model, run.id);
    const liveRun = { ...run, model }; // keep in-memory copy honest for the ledger

    const abort = new AbortController();
    const onEngineAbort = () => abort.abort();
    engineSignal.addEventListener('abort', onEngineAbort, { once: true });
    let wallclockFired = false;
    const wallclock = setTimeout(() => {
      wallclockFired = true;
      abort.abort();
    }, payload.maxWallclockMs ?? DEFAULT_WALLCLOCK_MS);

    const office = buildOfficeMcpServer(db, task, agent.role);
    const options: Options = {
      model,
      cwd,
      maxTurns: payload.maxTurns ?? DEFAULT_MAX_TURNS,
      maxBudgetUsd: payload.maxBudgetUsd ?? DEFAULT_MAX_BUDGET_USD,
      env: sanitizedAgentEnv(),
      systemPrompt: buildSystemPrompt(agent),
      allowedTools: [
        ...allowedToolsForRole(agent.role),
        'mcp__office__ask_teammate',
        'mcp__office__ask_boss',
      ],
      mcpServers: { office: office.mcp },
      permissionMode: 'dontAsk',
      hooks: buildToolGuardHooks(db, task, cwd),
      abortController: abort,
      ...(resumeSessionId ? { resume: resumeSessionId } : {}),
    };

    // Retrieval injection: relevant lessons only, never the whole memory pool.
    let prompt = buildTaskPrompt(task, resumeSessionId !== null);

    // Collaboration: the boss and this worker talk on the item's thread. Inject
    // it so the worker actually reads the boss's guidance / answer before acting
    // (this is what makes a comment — or a reply to ask_boss — reach the agent).
    const thread = listTaskMessages(db, task.id);
    if (thread.length > 0) {
      const lines = thread
        .map((m) => `- ${m.from_role === 'boss' ? '老闆' : m.from_role}:${m.content}`)
        .join('\n');
      prompt += `\n\n這張卡的討論(老闆與你的往來,先讀懂再動手):\n${lines}`;
    }

    const memories = retrieveMemories(db, agent.role, `${task.title}\n${task.description}`);
    if (memories.length > 0) {
      prompt += `\n\n相關經驗(公司記憶,供參考):\n${memories.map((m) => `- ${m.content}`).join('\n')}`;
      appendEvent(db, {
        type: 'memory_injected',
        taskId: task.id,
        runId: run.id,
        agentRole: agent.role,
        payload: { count: memories.length },
      });
    }

    try {
      const stream = query({ prompt, options });
      let outcome: RunOutcome | null = null;
      for await (const message of stream) {
        outcome = this.handleMessage(db, task, liveRun, message);
        if (outcome) break;
      }
      // If the worker asked the boss, that takes precedence over any result:
      // the item pauses waiting for a reply instead of going to QA.
      if (office.state.bossQuestion) {
        return {
          ok: false,
          retryable: false,
          blockedForBoss: true,
          bossQuestion: office.state.bossQuestion,
          summary: `等老闆回覆:${office.state.bossQuestion.slice(0, 200)}`,
        };
      }
      if (outcome) return outcome;
      // Stream ended without a result message: engine shutdown or wallclock.
      if (engineSignal.aborted) {
        return { ok: false, summary: 'aborted by engine shutdown', retryable: true };
      }
      return { ok: false, summary: 'run exceeded wallclock limit', retryable: false };
    } catch (err) {
      if (engineSignal.aborted) {
        return { ok: false, summary: 'aborted by engine shutdown', retryable: true };
      }
      if (wallclockFired) {
        // Over-budget is over-budget whether the SDK threw or ended cleanly.
        return { ok: false, summary: 'run exceeded wallclock limit', retryable: false };
      }
      const summary = err instanceof Error ? err.message : String(err);
      appendEvent(db, {
        type: 'run_error',
        taskId: task.id,
        runId: run.id,
        agentRole: agent.role,
        payload: { error: summary.slice(0, EVENT_TEXT_LIMIT) },
      });
      return { ok: false, summary: `sdk error: ${summary.slice(0, 300)}`, retryable: true };
    } finally {
      clearTimeout(wallclock);
      engineSignal.removeEventListener('abort', onEngineAbort);
    }
  }

  private handleMessage(
    db: DatabaseSync,
    task: Task,
    run: Run,
    message: SDKMessage,
  ): RunOutcome | null {
    if (message.type === 'system' && message.subtype === 'init') {
      db.prepare('UPDATE runs SET session_id = ? WHERE id = ?').run(
        message.session_id,
        run.id,
      );
      appendEvent(db, {
        type: 'session_started',
        taskId: task.id,
        runId: run.id,
        agentRole: task.assignee_role,
        payload: { sessionId: message.session_id, model: message.model },
      });
      return null;
    }

    if (message.type === 'assistant') {
      for (const block of message.message.content) {
        if (block.type === 'text' && block.text.trim()) {
          appendEvent(db, {
            type: 'agent_said',
            taskId: task.id,
            runId: run.id,
            agentRole: task.assignee_role,
            payload: { text: block.text.slice(0, EVENT_TEXT_LIMIT) },
          });
        } else if (block.type === 'tool_use') {
          appendEvent(db, {
            type: 'tool_used',
            taskId: task.id,
            runId: run.id,
            agentRole: task.assignee_role,
            payload: { tool: block.name },
          });
        }
      }
      return null;
    }

    if (message.type === 'result') {
      recordUsage(db, task, run, message);
      if (message.subtype === 'success' && !message.is_error) {
        return { ok: true, summary: message.result.slice(0, 2000), retryable: false };
      }
      const reason = message.subtype;
      // max_turns means the task is too big for its budget — a human or the
      // architect should look at it rather than burning tokens on retries.
      const retryable = reason === 'error_during_execution';
      return { ok: false, summary: `agent run failed: ${reason}`, retryable };
    }

    return null;
  }
}

function parsePayload(task: Task): AgentPayload {
  try {
    return JSON.parse(task.payload_json) as AgentPayload;
  } catch {
    return {};
  }
}

function loadIdentity(db: DatabaseSync, role: string): AgentIdentity {
  const row = db
    .prepare('SELECT role, display_name, persona FROM agents WHERE role = ?')
    .get(role) as { role: string; display_name: string; persona: string } | undefined;
  if (!row) {
    return { role, displayName: role, persona: '專業、務實。' };
  }
  return { role: row.role, displayName: row.display_name, persona: row.persona };
}

function loadModel(db: DatabaseSync, role: string): string | null {
  const row = db.prepare('SELECT model FROM agents WHERE role = ?').get(role) as
    | { model: string }
    | undefined;
  return row?.model ?? null;
}

/** If a previous run of this task was interrupted by an engine restart and has
 *  a session id, resume it instead of starting from scratch. */
export function findResumableSession(
  db: DatabaseSync,
  taskId: string,
  currentRunId: string,
): string | null {
  const row = db
    .prepare(
      `SELECT session_id FROM runs
       WHERE task_id = ? AND id != ? AND status = 'interrupted' AND session_id IS NOT NULL
       ORDER BY started_at DESC LIMIT 1`,
    )
    .get(taskId, currentRunId) as { session_id: string } | undefined;
  return row?.session_id ?? null;
}

export function recordUsage(
  db: DatabaseSync,
  task: Task,
  run: Run,
  result: {
    total_cost_usd: number;
    usage: { input_tokens: number; output_tokens: number };
  },
): void {
  const input = result.usage.input_tokens ?? 0;
  const output = result.usage.output_tokens ?? 0;
  db.prepare(
    'UPDATE runs SET input_tokens = ?, output_tokens = ?, cost_usd = ? WHERE id = ?',
  ).run(input, output, result.total_cost_usd, run.id);
  db.prepare(
    `INSERT INTO ledger (ts, run_id, task_id, model, input_tokens, output_tokens, cost_usd)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(nowIso(), run.id, task.id, run.model, input, output, result.total_cost_usd);
}
