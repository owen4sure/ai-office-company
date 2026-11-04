import type { DatabaseSync } from 'node:sqlite';
import { appendEvent } from '../bus/events.js';
import { addMessage } from '../bus/messages.js';
import { getTask, transition } from '../core/stateMachine.js';
import { nowIso, type Task } from '../core/types.js';
import type { Reviewer } from '../runtime/reviewRunner.js';
import { ensureWorkspace } from '../runtime/workspace.js';
import { extractMemories } from '../memory/extract.js';
import { notifyTelegram } from '../observability/telegram.js';

const MAX_QA_REJECTIONS = 3;

/**
 * Drives a task sitting in 'review' through the QA gate (and, after three
 * rejections, architect arbitration). Called by the scheduler.
 */
export async function processReview(
  db: DatabaseSync,
  taskId: string,
  reviewer: Reviewer,
): Promise<void> {
  const task = getTask(db, taskId);
  if (!task || task.status !== 'review') return;

  if (isQaSkipped(task)) {
    appendEvent(db, {
      type: 'qa_skipped',
      taskId: task.id,
      payload: { reason: 'chat/dm task — no deliverable to gate' },
    });
    finishDm(db, task);
    transition(db, task.id, 'done', { reason: 'qa skipped (chat task)' });
    return;
  }

  const workspace = ensureWorkspace(db, task);

  if (task.qa_rejections >= MAX_QA_REJECTIONS) {
    await runArbitration(db, task, workspace, reviewer);
    return;
  }

  const verdict = await reviewer.reviewTask(db, task, workspace);
  if (verdict.verdict === 'pass') {
    finishDm(db, task);
    const done = transition(db, task.id, 'done', { reason: 'qa passed', agentRole: 'qa' });
    void extractMemories(db, done).catch(() => null); // fire-and-forget lesson capture
    return;
  }

  const rejections = task.qa_rejections + 1;
  db.prepare('UPDATE tasks SET qa_rejections = ?, review_feedback = ?, updated_at = ? WHERE id = ?').run(
    rejections,
    verdict.reason,
    nowIso(),
    task.id,
  );
  transition(db, task.id, 'rejected', { reason: verdict.reason, agentRole: 'qa' });

  if (rejections >= MAX_QA_REJECTIONS) {
    // Third strike: straight to arbitration (rejected → review is the
    // dedicated arbitration path; the worker does NOT run again first).
    transition(db, task.id, 'review', { reason: 'awaiting arbitration', agentRole: 'architect' });
    return;
  }
  transition(db, task.id, 'queued', {
    reason: `rework ${rejections}/${MAX_QA_REJECTIONS}`,
    agentRole: 'qa',
  });
}

async function runArbitration(
  db: DatabaseSync,
  task: Task,
  workspace: string,
  reviewer: Reviewer,
): Promise<void> {
  const verdict = await reviewer.arbitrate(db, task, workspace);

  if (verdict.decision === 'accept') {
    transition(db, task.id, 'done', { reason: 'arbitration accept', agentRole: 'architect' });
    return;
  }

  const rounds = db
    .prepare("SELECT COUNT(*) AS n FROM events WHERE task_id = ? AND type = 'arbitration_verdict'")
    .get(task.id) as { n: number };
  if (verdict.decision === 'revise' && rounds.n >= 2) {
    // Two arbitrations already spent on this task: no third loop. Escalate.
    transition(db, task.id, 'rejected', { reason: 'arbitration cap', agentRole: 'architect' });
    transition(db, task.id, 'dead_letter', { reason: '仲裁兩輪仍失敗,升級老闆', agentRole: 'architect' });
    void notifyTelegram(`🚨 AI Office:任務「${task.title}」兩輪仲裁仍做不出來,等你處置。`);
    return;
  }
  if (verdict.decision === 'revise') {
    db.prepare(
      `UPDATE tasks SET description = description || ?, qa_rejections = 0, review_feedback = NULL, updated_at = ? WHERE id = ?`,
    ).run(`\n\n[老石仲裁後的修正指示]\n${verdict.instructions}`, nowIso(), task.id);
    transition(db, task.id, 'rejected', { reason: 'arbitration revise', agentRole: 'architect' });
    transition(db, task.id, 'queued', { reason: 'rework with revised instructions' });
    return;
  }

  transition(db, task.id, 'rejected', { reason: 'arbitration kill', agentRole: 'architect' });
  transition(db, task.id, 'dead_letter', {
    reason: `老石判定此路不通:${verdict.instructions}`,
    agentRole: 'architect',
  });
  void notifyTelegram(`🚨 AI Office:任務「${task.title}」三連拒後老石判死,等你處置(requeue 或取消)。`);
}

interface DmPayload {
  readonly kind?: string;
  readonly skipQa?: boolean;
}

function parsePayload(task: Task): DmPayload {
  try {
    return JSON.parse(task.payload_json) as DmPayload;
  } catch {
    return {};
  }
}

function isQaSkipped(task: Task): boolean {
  const payload = parsePayload(task);
  return payload.skipQa === true || payload.kind === 'dm';
}

/** DM tasks: the deliverable IS the reply — post it back to the boss. */
function finishDm(db: DatabaseSync, task: Task): void {
  const payload = parsePayload(task);
  if (payload.kind !== 'dm') return;
  addMessage(db, {
    channel: 'dm',
    fromRole: task.assignee_role ?? 'unknown',
    toRole: 'boss',
    taskId: task.id,
    content: task.result_summary ?? '(沒有回覆內容)',
  });
}
