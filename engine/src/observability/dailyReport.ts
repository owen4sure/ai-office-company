import type { DatabaseSync } from 'node:sqlite';
import { addMessage } from '../bus/messages.js';
import { notifyTelegram } from './telegram.js';

/**
 * Deterministic daily standup — compiled from the event stream and ledger,
 * zero tokens (CLAUDE.md rule 8: no LLM for what code can do).
 */
export function buildDailyReport(db: DatabaseSync, sinceUtcIso: string): string {
  const doneTasks = db
    .prepare(
      `SELECT t.title, t.assignee_role FROM events e JOIN tasks t ON t.id = e.task_id
       WHERE e.type = 'task_status_changed' AND e.ts >= ? AND e.payload_json LIKE '%"to":"done"%'
       GROUP BY t.id LIMIT 30`,
    )
    .all(sinceUtcIso) as Array<{ title: string; assignee_role: string | null }>;

  const rejects = db
    .prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'qa_verdict' AND ts >= ? AND payload_json LIKE '%\"verdict\":\"reject\"%'")
    .get(sinceUtcIso) as { n: number };

  const cost = db
    .prepare('SELECT COALESCE(SUM(cost_usd),0) AS c, COALESCE(SUM(output_tokens),0) AS o FROM ledger WHERE ts >= ?')
    .get(sinceUtcIso) as { c: number; o: number };

  const stuck = db
    .prepare("SELECT title FROM tasks WHERE status = 'dead_letter' LIMIT 10")
    .all() as Array<{ title: string }>;

  const pending = db
    .prepare("SELECT title FROM decisions WHERE status = 'pending' LIMIT 10")
    .all() as Array<{ title: string }>;

  const lines = [
    `📋 AI Office 日報`,
    ``,
    `✅ 完成任務 ${doneTasks.length} 件` +
      (doneTasks.length > 0
        ? ':\n' + doneTasks.map((t) => `  · ${t.title}(${t.assignee_role ?? '?'})`).join('\n')
        : ''),
    `🔍 QA 退件 ${rejects.n} 次`,
    `💰 今日花費 $${cost.c.toFixed(3)}(輸出 ${cost.o} tokens)`,
  ];
  if (stuck.length > 0) {
    lines.push(`🚨 卡死待處置 ${stuck.length} 件:\n` + stuck.map((t) => `  · ${t.title}`).join('\n'));
  }
  if (pending.length > 0) {
    lines.push(`🔔 等你決策 ${pending.length} 件:\n` + pending.map((d) => `  · ${d.title}`).join('\n'));
  }
  return lines.join('\n');
}

export async function publishDailyReport(db: DatabaseSync, sinceUtcIso: string): Promise<void> {
  const report = buildDailyReport(db, sinceUtcIso);
  addMessage(db, { channel: 'public', fromRole: 'scribe', content: report });
  await notifyTelegram(report);
}
