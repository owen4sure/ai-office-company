/**
 * Independent Telegram channel for AI Office (NOT Hermes's bot — CLAUDE.md
 * rule 19). No-ops silently until the boss configures:
 *   AI_OFFICE_TG_TOKEN  — bot token from @BotFather
 *   AI_OFFICE_TG_CHAT   — chat id to notify
 */
export function telegramConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.AI_OFFICE_TG_TOKEN && env.AI_OFFICE_TG_CHAT);
}

export async function notifyTelegram(
  text: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  if (!telegramConfigured(env)) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.AI_OFFICE_TG_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.AI_OFFICE_TG_CHAT, text: text.slice(0, 4000) }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch (err) {
    console.error('[telegram] notify failed:', err instanceof Error ? err.message : err);
    return false;
  }
}
