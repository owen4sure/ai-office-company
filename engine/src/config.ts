import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface EngineConfig {
  readonly dbPath: string;
  readonly wikiDir: string;
  readonly port: number;
  readonly maxConcurrentRuns: number;
  readonly schedulerTickMs: number;
  /** Shared secret required on every API call (except /health). Unset = open
   *  (dev). Set it — especially before exposing the dashboard via a tunnel. */
  readonly secret: string | null;
  /** OpenAI-compatible aggregator, used only for the free-tier advisor brief
   *  (never for the Claude-based AI employees). null = feature stays off. */
  readonly openaiCompat: { apiKey: string; baseUrl: string } | null;
}

/** Minimal .env parser (KEY=VALUE per line, `#` comments) — mirrors the
 *  pattern already used elsewhere in this codebase (lib/hermesRunner.ts) so
 *  the engine can read the same .env.local the Next.js app uses, without
 *  adding a dotenv dependency. Only fills keys not already set in env. */
function loadDotEnvFallback(env: NodeJS.ProcessEnv): void {
  try {
    // This file compiles to engine/dist/config.js (dev: runs from engine/src/config.ts
    // via tsx) — either way it's two levels below the repo root: engine/{src,dist}/.
    const here = dirname(fileURLToPath(import.meta.url));
    const repoRoot = join(here, '..', '..');
    const envPath = join(repoRoot, '.env.local');
    if (!existsSync(envPath)) return;
    for (const line of readFileSync(envPath, 'utf-8').split('\n')) {
      const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
      if (!m || line.trim().startsWith('#')) continue;
      const key = m[1];
      const value = m[2];
      if (key && value !== undefined && env[key] === undefined) env[key] = value.trim();
    }
  } catch {
    /* .env.local is optional; missing/unreadable is not an error */
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): EngineConfig {
  loadDotEnvFallback(env);
  const dataDir = env.AI_OFFICE_HOME ?? join(homedir(), '.ai-office');
  const port = Number(env.AI_OFFICE_PORT ?? 8890);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid AI_OFFICE_PORT: ${env.AI_OFFICE_PORT}`);
  }
  const secret = env.AI_OFFICE_SECRET?.trim();
  const apiKey = env.OPENAI_COMPAT_API_KEY?.trim();
  const baseUrl = env.OPENAI_COMPAT_BASE_URL?.trim();
  return {
    dbPath: env.AI_OFFICE_DB ?? join(dataDir, 'office.db'),
    wikiDir: join(dataDir, 'wiki'),
    port,
    maxConcurrentRuns: Number(env.AI_OFFICE_MAX_CONCURRENT ?? 3),
    schedulerTickMs: Number(env.AI_OFFICE_TICK_MS ?? 1000),
    secret: secret && secret.length > 0 ? secret : null,
    openaiCompat: apiKey && baseUrl ? { apiKey, baseUrl: baseUrl.replace(/\/+$/, '') } : null,
  };
}

export const ENGINE_VERSION = '0.1.0';
