/**
 * Shared runtime guard rails for every agent session.
 *
 * Two protections live here:
 * 1. sanitizedAgentEnv() — the env handed to an agent's subprocess. Agents get
 *    Bash/WebFetch, so any secret in the engine's own environment (Gemini keys,
 *    Telegram bot token, the API shared secret) would be readable via `env` and
 *    exfiltratable via `curl`. We strip those before spawning. Anthropic/Claude
 *    credentials are deliberately kept — the agent CLI needs them to run.
 * 2. DEFAULT_MAX_BUDGET_USD — a hard per-run dollar cap. maxTurns + wallclock
 *    bound a run, but a chatty run can still burn a lot inside those limits;
 *    the SDK stops the query with `error_max_budget_usd` when this is exceeded.
 */

/** App-owned secrets an agent never needs and must not be able to read. */
const SECRET_ENV_KEYS: readonly string[] = [
  'GEMINI_API_KEY',
  'GEMINI_API_KEYS',
  'AI_OFFICE_TG_TOKEN',
  'AI_OFFICE_TG_CHAT',
  'AI_OFFICE_SECRET',
  'OPENAI_COMPAT_API_KEY',
  'OPENAI_COMPAT_BASE_URL',
];

/**
 * Copy of process.env with app secrets removed. Everything the agent CLI needs
 * (PATH, HOME, Anthropic/Claude credentials, etc.) is preserved.
 */
export function sanitizedAgentEnv(
  base: NodeJS.ProcessEnv = process.env,
): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...base };
  for (const key of SECRET_ENV_KEYS) delete env[key];
  return env;
}

/** Per-run USD ceiling. Override per task via payload.maxBudgetUsd. */
export const DEFAULT_MAX_BUDGET_USD = 2;

/** A cheaper cap for review/planning/consult sessions (they should be short). */
export const REVIEW_MAX_BUDGET_USD = 1;
