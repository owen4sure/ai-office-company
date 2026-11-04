import type { DatabaseSync } from 'node:sqlite';
import { appendEvent } from '../bus/events.js';
import { addMessage } from '../bus/messages.js';
import { pruneMemories } from '../memory/store.js';
import { syncMemoryWiki } from '../memory/wiki.js';
import { publishDailyReport } from '../observability/dailyReport.js';
import { generateMorningBrief, type OpenAiCompatConfig } from '../observability/advisorBrief.js';
import { notifyTelegram } from '../observability/telegram.js';

export interface HousekeepingOptions {
  readonly wikiDir: string;
  readonly openaiCompat: OpenAiCompatConfig | null;
}

/**
 * Hourly housekeeping: daily report at 21:00 Taipei, morning brief at 09:00,
 * daily memory pruning + wiki export, 4-hourly reminders for stale pending
 * decisions. All idempotent via meta keys, so restarts never double-fire.
 */
const HOUR_MS = 3600 * 1000;

export function startHousekeeping(db: DatabaseSync, opts: HousekeepingOptions): NodeJS.Timeout {
  const timer = setInterval(() => runHousekeeping(db, opts).catch((err) => {
    console.error('[housekeeping] error:', err);
  }), HOUR_MS);
  void runHousekeeping(db, opts).catch(() => null);
  return timer;
}

export async function runHousekeeping(
  db: DatabaseSync,
  opts: HousekeepingOptions,
  now: Date = new Date(),
): Promise<void> {
  const taipeiDate = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
  const taipeiHour = Number(
    now.toLocaleString('en-US', { timeZone: 'Asia/Taipei', hour: 'numeric', hour12: false }),
  );

  // Daily report at/after 21:00 Taipei, once per day.
  if (taipeiHour >= 21 && getMeta(db, 'last_daily_report') !== taipeiDate) {
    setMeta(db, 'last_daily_report', taipeiDate);
    const dayStart = new Date(`${taipeiDate}T00:00:00+08:00`).toISOString();
    await publishDailyReport(db, dayStart);
    appendEvent(db, { type: 'daily_report_published', payload: { date: taipeiDate } });
  }

  // Morning brief at/after 09:00 Taipei, once per day — the "subconscious"
  // writes before the boss asks. Silently skipped if no free-tier key is set.
  if (opts.openaiCompat && taipeiHour >= 9 && getMeta(db, 'last_morning_brief') !== taipeiDate) {
    setMeta(db, 'last_morning_brief', taipeiDate);
    const brief = await generateMorningBrief(db, opts.openaiCompat);
    if (brief) {
      addMessage(db, { channel: 'public', fromRole: 'coo', content: brief });
      await notifyTelegram(brief);
      appendEvent(db, { type: 'morning_brief_published', payload: { date: taipeiDate } });
    }
  }

  // Memory pruning, once per day.
  if (getMeta(db, 'last_memory_prune') !== taipeiDate) {
    setMeta(db, 'last_memory_prune', taipeiDate);
    const pruned = pruneMemories(db, now.getTime());
    if (pruned > 0) appendEvent(db, { type: 'memories_pruned', payload: { pruned } });
  }

  // Memory wiki export: cheap deterministic file write, refresh every tick so
  // the Markdown notebook never lags more than an hour behind SQLite.
  try {
    syncMemoryWiki(db, opts.wikiDir);
  } catch (err) {
    console.error('[housekeeping] memory wiki sync failed:', err);
  }

  // Stale pending decisions: remind at most every 4 hours.
  const stale = db
    .prepare("SELECT COUNT(*) AS n FROM decisions WHERE status = 'pending' AND ts < ?")
    .get(new Date(now.getTime() - 4 * HOUR_MS).toISOString()) as { n: number };
  if (stale.n > 0) {
    const lastReminder = Number(getMeta(db, 'last_decision_reminder') ?? 0);
    if (now.getTime() - lastReminder > 4 * HOUR_MS) {
      setMeta(db, 'last_decision_reminder', String(now.getTime()));
      await notifyTelegram(`🔔 AI Office:有 ${stale.n} 件決策等你超過 4 小時了,dashboard 看一下。`);
    }
  }
}

function getMeta(db: DatabaseSync, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function setMeta(db: DatabaseSync, key: string, value: string): void {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, value);
}
