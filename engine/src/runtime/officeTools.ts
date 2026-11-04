import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk';
import type { McpSdkServerConfigWithInstance } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { DatabaseSync } from 'node:sqlite';
import { appendEvent } from '../bus/events.js';
import { addMessage } from '../bus/messages.js';
import type { Task } from '../core/types.js';
import { STAFF } from '../db/seed.js';
import { sanitizedAgentEnv, REVIEW_MAX_BUDGET_USD } from './guardrails.js';

/**
 * In-process MCP server exposing office collaboration tools to worker
 * sessions. ask_teammate = REAL collaboration: the teammate answers in a
 * fresh one-shot session with their own persona and model. Guard rails:
 * max 3 asks per run, no nested asks (the teammate can't ask further).
 */
const MAX_ASKS_PER_RUN = 3;
const TEAMMATE_MAX_TURNS = 6;

const askableRoles = STAFF.map((s) => s.role) as [string, ...string[]];

/** Mutable state the runner reads after a session ends: if the worker asked
 *  the boss, the task pauses (blocked) waiting for a reply instead of finishing. */
export interface OfficeToolsState {
  bossQuestion: string | null;
}

export function buildOfficeMcpServer(
  db: DatabaseSync,
  task: Task,
  askerRole: string,
): { mcp: McpSdkServerConfigWithInstance; state: OfficeToolsState } {
  let asksUsed = 0;
  const state: OfficeToolsState = { bossQuestion: null };

  const askBoss = tool(
    'ask_boss',
    '遇到只有老闆能決定的事(方向取捨、缺關鍵資訊、需要授權)時問老闆。這會讓任務暫停、等老闆回覆才繼續——所以只在真的卡住、且不是自己查或問同事能解決時才用。',
    {
      question: z.string().min(5).describe('要問老闆的具體問題,自包含'),
    },
    async (args) => {
      state.bossQuestion = args.question;
      addMessage(db, {
        channel: 'ask',
        fromRole: askerRole,
        toRole: 'boss',
        taskId: task.id,
        content: args.question,
      });
      return textResult('已把問題送給老闆,這個任務會暫停等老闆回覆。請先收尾這一輪、不要硬猜答案。');
    },
  );

  const askTeammate = tool(
    'ask_teammate',
    '問一位同事一個具體問題(他們會真的思考並回答)。同事看不到你的對話,問題要自包含。每個任務最多問 3 次。',
    {
      role: z.enum(askableRoles).describe('要問的同事 role'),
      question: z.string().min(10).describe('自包含的具體問題'),
    },
    async (args) => {
      if (args.role === askerRole) {
        return textResult('不能問自己。');
      }
      if (asksUsed >= MAX_ASKS_PER_RUN) {
        return textResult(`已用完 ${MAX_ASKS_PER_RUN} 次提問額度,自己決定吧。`);
      }
      asksUsed += 1;

      addMessage(db, {
        channel: 'ask',
        fromRole: askerRole,
        toRole: args.role,
        taskId: task.id,
        content: args.question,
      });

      const answer = await runTeammateOneShot(db, args.role, args.question, task);

      addMessage(db, {
        channel: 'ask',
        fromRole: args.role,
        toRole: askerRole,
        taskId: task.id,
        content: answer,
      });
      return textResult(answer);
    },
  );

  const mcp = createSdkMcpServer({ name: 'office', version: '1.0.0', tools: [askTeammate, askBoss] });
  return { mcp, state };
}

async function runTeammateOneShot(
  db: DatabaseSync,
  role: string,
  question: string,
  task: Task,
): Promise<string> {
  const agent = db
    .prepare('SELECT display_name, persona, model FROM agents WHERE role = ?')
    .get(role) as { display_name: string; persona: string; model: string } | undefined;
  if (!agent) return `(查無此同事:${role})`;

  appendEvent(db, {
    type: 'teammate_consulted',
    taskId: task.id,
    agentRole: role,
    payload: { question: question.slice(0, 300) },
  });

  try {
    const stream = query({
      prompt: `同事拿一個問題來問你,直接給出專業、可行動的答案(不要反問,資訊不足就給附帶假設的最佳答案):\n\n${question}`,
      options: {
        model: agent.model,
        maxTurns: TEAMMATE_MAX_TURNS,
        maxBudgetUsd: REVIEW_MAX_BUDGET_USD,
        env: sanitizedAgentEnv(),
        systemPrompt: `你是 AI Office 的「${agent.display_name}」(${role})。個性:${agent.persona} 現在是同事間的快速諮詢,答案要短而有料。`,
        allowedTools: ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'],
        permissionMode: 'dontAsk',
      },
    });
    for await (const message of stream) {
      if (message.type === 'result') {
        if (message.subtype === 'success') return message.result;
        return `(${agent.display_name} 沒能回答:${message.subtype})`;
      }
    }
    return `(${agent.display_name} 沒有回應)`;
  } catch (err) {
    return `(諮詢失敗:${err instanceof Error ? err.message : String(err)})`;
  }
}

function textResult(text: string): { content: Array<{ type: 'text'; text: string }> } {
  return { content: [{ type: 'text', text }] };
}
