import type { DatabaseSync } from 'node:sqlite';
import { nowIso } from '../core/types.js';

/**
 * Read-only aggregates for the boss dashboard (trend cards).
 * Taipei has no DST, so `date(ts, '+8 hours')` is a correct day bucket.
 * All queries are indexed / bounded — safe for the sync sqlite handler.
 */

export interface DayStat {
  readonly day: string; // YYYY-MM-DD (Asia/Taipei)
  readonly costUsd: number;
  readonly doneTasks: number;
}

export function buildStats(db: DatabaseSync): Record<string, unknown> {
  const days = lastTaipeiDays(7);
  const sinceUtc = new Date(`${days[0]}T00:00:00+08:00`).toISOString();

  const costRows = db
    .prepare(
      `SELECT date(ts, '+8 hours') AS day, COALESCE(SUM(cost_usd), 0) AS c
       FROM ledger WHERE ts >= ? GROUP BY day`,
    )
    .all(sinceUtc) as Array<{ day: string; c: number }>;

  const doneRows = db
    .prepare(
      `SELECT date(ts, '+8 hours') AS day, COUNT(*) AS n
       FROM events
       WHERE type = 'task_status_changed' AND ts >= ? AND payload_json LIKE '%"to":"done"%'
       GROUP BY day`,
    )
    .all(sinceUtc) as Array<{ day: string; n: number }>;

  const costByDay = new Map(costRows.map((r) => [r.day, r.c]));
  const doneByDay = new Map(doneRows.map((r) => [r.day, r.n]));

  const totalCost = db.prepare('SELECT COALESCE(SUM(cost_usd), 0) AS c FROM ledger').get() as {
    c: number;
  };
  const totalDone = db
    .prepare("SELECT COUNT(*) AS n FROM tasks WHERE status = 'done'")
    .get() as { n: number };
  const activeMemories = db
    .prepare("SELECT COUNT(*) AS n FROM memories WHERE status = 'active'")
    .get() as { n: number };

  return {
    ok: true,
    ts: nowIso(),
    days: days.map(
      (day): DayStat => ({
        day,
        costUsd: costByDay.get(day) ?? 0,
        doneTasks: doneByDay.get(day) ?? 0,
      }),
    ),
    totalCostUsd: totalCost.c,
    totalDoneTasks: totalDone.n,
    activeMemories: activeMemories.n,
  };
}

export function listMemories(
  db: DatabaseSync,
  owner: string | null,
  sendJson: (status: number, payload: unknown) => void,
): void {
  const rows = owner
    ? db
        .prepare(
          `SELECT id, owner, tier, content, confidence, created_at, last_used_at
           FROM memories WHERE status = 'active' AND owner = ?
           ORDER BY created_at DESC LIMIT 200`,
        )
        .all(owner)
    : db
        .prepare(
          `SELECT id, owner, tier, content, confidence, created_at, last_used_at
           FROM memories WHERE status = 'active'
           ORDER BY created_at DESC LIMIT 200`,
        )
        .all();
  sendJson(200, { ok: true, memories: rows });
}

/** Last n calendar days in Asia/Taipei, oldest first, including today. */
function lastTaipeiDays(n: number): string[] {
  const out: string[] = [];
  const now = Date.now();
  for (let i = n - 1; i >= 0; i -= 1) {
    out.push(
      new Date(now - i * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }),
    );
  }
  return out;
}
