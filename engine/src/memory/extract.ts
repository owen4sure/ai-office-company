import { query } from '@anthropic-ai/claude-agent-sdk';
import type { DatabaseSync } from 'node:sqlite';
import { appendEvent } from '../bus/events.js';
import type { Task } from '../core/types.js';
import { addMemory } from './store.js';

/**
 * After a task passes QA, a cheap model distills at most 2 reusable lessons
 * into the assignee's memory. Fire-and-forget; failures only log an event.
 * Gated: real work runs only (no DM chatter, no fake-runner tests).
 */
const SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    memories: {
      type: 'array',
      maxItems: 2,
      items: {
        type: 'object',
        properties: {
          content: { type: 'string' },
          confidence: { type: 'number' },
        },
        required: ['content', 'confidence'],
      },
    },
  },
  required: ['memories'],
};

export function shouldExtract(task: Task): boolean {
  try {
    const payload = JSON.parse(task.payload_json) as { runner?: string; kind?: string };
    if (payload.runner === 'fake' || payload.kind === 'dm') return false;
  } catch {
    /* extract by default */
  }
  return task.assignee_role !== null;
}

export async function extractMemories(db: DatabaseSync, task: Task): Promise<void> {
  if (!shouldExtract(task)) return;
  const role = task.assignee_role ?? 'shared';
  try {
    const stream = query({
      prompt: [
        '一個任務剛完成並通過驗收。抽出「下次做類似任務時真的有用」的教訓,最多 2 條,沒有就給空陣列。',
        '教訓要具體可行動(技術選型、踩過的坑、有效做法),不要空話。confidence 0-1。',
        `任務:${task.title}`,
        `描述:${task.description.slice(0, 800)}`,
        `交付摘要:${(task.result_summary ?? '').slice(0, 800)}`,
        task.review_feedback ? `曾被 QA 退件的理由:${task.review_feedback.slice(0, 300)}` : '',
      ].join('\n'),
      options: {
        model: 'haiku',
        maxTurns: 2,
        systemPrompt: '你是公司記憶管理員小記,只留真金,垃圾記憶比沒記憶更糟。',
        allowedTools: [],
        permissionMode: 'dontAsk',
        outputFormat: { type: 'json_schema', schema: SCHEMA },
      },
    });
    for await (const message of stream) {
      if (message.type === 'result') {
        if (message.subtype === 'success' && message.structured_output) {
          const { memories } = message.structured_output as {
            memories: Array<{ content: string; confidence: number }>;
          };
          for (const memory of memories) {
            addMemory(db, { owner: role, content: memory.content, confidence: memory.confidence });
          }
          if (memories.length > 0) {
            appendEvent(db, {
              type: 'memory_saved',
              taskId: task.id,
              agentRole: role,
              payload: { count: memories.length },
            });
          }
        }
        return;
      }
    }
  } catch (err) {
    appendEvent(db, {
      type: 'memory_extract_failed',
      taskId: task.id,
      payload: { error: err instanceof Error ? err.message : String(err) },
    });
  }
}
