import type { DatabaseSync } from 'node:sqlite';
import { buildOverview } from '../api/overview.js';

/**
 * Morning proactive briefing (inspired by OpenHuman's "subconscious" — a
 * background loop that keeps thinking and writes a briefing before the human
 * asks). Runs entirely on the free OpenAI-compatible endpoint via the
 * "阿督" persona already exposed as the dashboard's Advisor page, so it costs
 * nothing against the Claude budget. If no OPENAI_COMPAT key is configured,
 * this silently does nothing — it's an optional add-on, not a dependency.
 */
export interface OpenAiCompatConfig {
  readonly apiKey: string;
  readonly baseUrl: string;
}

const ADVISOR_MODEL = 'glm-5.2';

const SYSTEM_PROMPT = `你是「阿督」,AI Office 的資深監工顧問。
現在是每天早上主動寫給老闆的晨間簡報,不是回答問題——不用打招呼問候,直接切重點。
風格:繁體中文、口語、精簡、有洞察;老闆是非工程背景的產品人,講人話。
只根據下面提供的即時公司狀況寫,資料不足就老實說,絕不編造數字。`;

function buildContext(ov: ReturnType<typeof buildOverview>): string {
  const o = ov as {
    todayCostUsd?: number;
    todayDoneTasks?: number;
    pendingDecisions?: number;
    tasksByStatus?: Record<string, number>;
    projects?: Array<{
      name: string;
      status: string;
      total_milestones?: number;
      done_milestones?: number;
      active_milestone?: string | null;
      total_cost_usd?: number;
    }>;
    employees?: Array<{ displayName: string; role: string; state: string; currentTask?: string | null }>;
  };
  const money = (n: number | undefined) => `$${(n ?? 0).toFixed(2)}`;
  const projects =
    (o.projects ?? [])
      .map(
        (p) =>
          `- ${p.name}【${p.status}】里程碑 ${p.done_milestones ?? 0}/${p.total_milestones ?? 0},進行中:${p.active_milestone ?? '無'},累計花費 ${money(p.total_cost_usd)}`,
      )
      .join('\n') || '(目前沒有專案)';
  const employees =
    (o.employees ?? [])
      .map((e) => `- ${e.displayName}:${e.state === 'working' ? '忙碌 — ' + (e.currentTask ?? '') : '閒置'}`)
      .join('\n') || '(沒有員工資料)';
  return [
    `昨日花費 ${money(o.todayCostUsd)},完成任務 ${o.todayDoneTasks ?? 0} 件,待簽核決策 ${o.pendingDecisions ?? 0} 件。`,
    `任務狀態分佈:${JSON.stringify(o.tasksByStatus ?? {})}`,
    `專案:\n${projects}`,
    `員工:\n${employees}`,
  ].join('\n\n');
}

export async function generateMorningBrief(
  db: DatabaseSync,
  compat: OpenAiCompatConfig,
): Promise<string | null> {
  try {
    const overview = buildOverview(db);
    const context = buildContext(overview);
    const res = await fetch(`${compat.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${compat.apiKey}` },
      body: JSON.stringify({
        model: ADVISOR_MODEL,
        messages: [
          { role: 'system', content: `${SYSTEM_PROMPT}\n\n【即時公司狀況】\n${context}` },
          { role: 'user', content: '寫今天的晨間簡報。' },
        ],
        max_tokens: 600,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data?.choices?.[0]?.message?.content?.trim();
    return content ? `☀️ 阿督的晨間簡報\n\n${content}` : null;
  } catch (err) {
    console.error('[advisorBrief] failed:', err instanceof Error ? err.message : err);
    return null;
  }
}
