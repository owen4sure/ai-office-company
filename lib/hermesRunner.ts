import { spawn, spawnSync } from 'child_process'
import path from 'path'
import os from 'os'
import fs from 'fs'

/**
 * Hermes bridge — lets AI Office delegate tasks that the local Claude Code agents
 * can't do, chiefly **browser automation** (e.g. provisioning a Supabase project
 * via its persistent logged-in browser profile).
 *
 * Hermes is invoked non-interactively via `hermes -z <prompt> --yolo`, mirroring
 * how claudeRunner spawns `claude -p`. Everything is best-effort: if Hermes is not
 * installed or not authenticated, callers fall back to the zero-setup SQLite path.
 */

const HERMES_BIN_CANDIDATES = [
  path.join(os.homedir(), '.local', 'bin', 'hermes'),
  '/opt/homebrew/bin/hermes',
  '/usr/local/bin/hermes',
]

const HERMES_TIMEOUT = 8 * 60_000  // 8 min — browser provisioning (project spin-up) is slow

/** Resolve the hermes binary path, or null if not found on disk/PATH. */
export function hermesBinPath(): string | null {
  for (const c of HERMES_BIN_CANDIDATES) {
    if (fs.existsSync(c)) return c
  }
  // Fall back to PATH lookup
  const which = spawnSync('which', ['hermes'], { encoding: 'utf-8' })
  const p = which.stdout?.trim()
  return p && fs.existsSync(p) ? p : null
}

interface HermesReadiness {
  installed: boolean
  /** true only if a provider is configured AND its model endpoint is actually reachable */
  ready: boolean
  reason?: string
}

/**
 * Resolve the configured model base URL — checks ~/.hermes/config.yaml (model.base_url),
 * then LM_BASE_URL in ~/.hermes/.env, then the lmstudio default. Returns null if none.
 */
export function hermesModelBaseUrl(): string | null {
  const home = os.homedir()
  const readFile = (p: string): string => {
    try { return fs.readFileSync(path.join(home, '.hermes', p), 'utf-8') } catch { return '' }
  }
  const cfg = readFile('config.yaml')
  const env = readFile('.env')
  const provider = cfg.match(/^\s*provider:\s*(\S+)/m)?.[1]?.trim().toLowerCase() ?? ''

  // Provider-aware: each provider's reachability target differs.
  if (provider === 'gemini') {
    const m = env.match(/^\s*GEMINI_BASE_URL\s*=\s*(\S+)/m)
    return m?.[1]?.trim() || 'https://generativelanguage.googleapis.com/v1beta/openai'
  }
  // config.yaml model.base_url (e.g. lmstudio override)
  const cfgBase = cfg.match(/^\s*base_url:\s*(\S+)/m)
  if (cfgBase?.[1]) return cfgBase[1].trim()
  // LM_BASE_URL in .env (lmstudio default path)
  const lmBase = env.match(/^\s*LM_BASE_URL\s*=\s*(\S+)/m)
  if (lmBase?.[1]) return lmBase[1].trim()
  return null
}

/**
 * Is the model endpoint actually reachable? Quick curl with a short timeout.
 * Any HTTP response (even 401/404) counts as reachable; only a connection
 * failure (curl http_code 000) counts as down.
 */
function endpointReachable(baseUrl: string): boolean {
  const url = baseUrl.replace(/\/+$/, '') + '/models'
  const res = spawnSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '4', url], {
    encoding: 'utf-8', timeout: 6_000,
  })
  const code = (res.stdout ?? '').trim()
  return code !== '' && code !== '000'
}

/**
 * Readiness probe. Hermes is "ready" only when a provider is configured AND the
 * model endpoint actually answers — so a remote/offline model (e.g. a Mac mini
 * that isn't reachable from here) correctly degrades to the SQLite path instead
 * of producing milestones that fail at runtime.
 *
 * Cached with a short TTL so the system self-heals when the endpoint comes alive.
 */
let _readinessCache: { value: HermesReadiness; at: number } | null = null
const READINESS_TTL = 60_000

export function hermesReadiness(): HermesReadiness {
  if (_readinessCache && Date.now() - _readinessCache.at < READINESS_TTL) {
    return _readinessCache.value
  }
  const cache = (v: HermesReadiness): HermesReadiness => {
    _readinessCache = { value: v, at: Date.now() }
    return v
  }

  const bin = hermesBinPath()
  if (!bin) {
    return cache({ installed: false, ready: false, reason: 'hermes 未安裝（找不到 binary）' })
  }

  // `hermes status` exits 0 and prints provider/auth state without calling a model.
  const res = spawnSync(bin, ['status'], { encoding: 'utf-8', timeout: 30_000 })
  const out = `${res.stdout ?? ''}${res.stderr ?? ''}`

  // Hard fail signal — explicit "no provider" error means definitely not ready.
  if (/No inference provider configured/i.test(out)) {
    return cache({ installed: true, ready: false, reason: '尚未設定推理供應商（請先跑 `hermes model`）' })
  }

  // Provider configured?
  // (a) An OAuth provider shows a ticked "✓ … logged in/active" line.
  const PROVIDER_HINT = /provider|logged in|active|api key|anthropic|openai|openrouter|copilot|codex|oauth|portal|gemini|deepseek|lmstudio|lm studio/i
  const NEGATED = /not set|not logged|not configured|✗/i
  const tickedProvider = out
    .split('\n')
    .some(l => l.includes('✓') && PROVIDER_HINT.test(l) && !NEGATED.test(l))

  // (b) A concrete provider is configured (status "Provider:" line is a real name,
  //     not the unconfigured "Auto"/"None"). Covers api-key providers like lmstudio.
  const providerLine = out.split('\n').find(l => /^\s*Provider:/i.test(l))
  const providerValue = providerLine?.replace(/^\s*Provider:\s*/i, '').trim() ?? ''
  const concreteProvider = providerValue.length > 0 && !/^(auto|none|not\b)/i.test(providerValue)

  if (!tickedProvider && !concreteProvider) {
    return cache({ installed: true, ready: false, reason: '尚未設定推理供應商（請先跑 `hermes model`）' })
  }

  // Provider configured — now require the model endpoint to actually be reachable.
  // This is the key gate: a remote model (e.g. on a Mac mini not reachable from
  // here) makes Hermes "configured but offline" → degrade to the SQLite path so
  // nothing fails mid-build. Self-heals via the cache TTL when the endpoint returns.
  const baseUrl = hermesModelBaseUrl()
  if (baseUrl && !endpointReachable(baseUrl)) {
    return cache({
      installed: true, ready: false,
      reason: `模型端點連不到（${baseUrl}）。本機 + SQLite 仍可全自動運作；端點上線後會自動接上。`,
    })
  }

  return cache({ installed: true, ready: true })
}

/** For tests / after config changes — force the next probe to re-run. */
export function resetHermesReadinessCache(): void {
  _readinessCache = null
}

export interface HermesResult {
  ok: boolean
  output: string
  reason?: string
}

/**
 * Run a one-shot Hermes task with browser tools enabled.
 * Returns { ok:false } (never throws) so the sprint loop can fall back cleanly.
 */
export function runHermesAgent(
  prompt: string,
  cwd: string,
  onChunk?: (text: string) => void,
): Promise<HermesResult> {
  const bin = hermesBinPath()
  if (!bin) return Promise.resolve({ ok: false, output: '', reason: 'hermes 未安裝' })

  return new Promise((resolve) => {
    const proc = spawn(bin, [
      '-z', prompt,
      '--yolo',                       // skip confirmations (non-interactive)
      '-t', 'browser',                // enable browser automation toolset
      '--accept-hooks',               // don't block on shell-hook prompts
    ], { cwd, stdio: ['ignore', 'pipe', 'pipe'] })

    const timeout = setTimeout(() => {
      proc.kill('SIGTERM')
      resolve({ ok: false, output, reason: `hermes 逾時（${HERMES_TIMEOUT / 1000}s）` })
    }, HERMES_TIMEOUT)

    let output = ''
    let stderrBuf = ''
    proc.stdout.on('data', (d: Buffer) => { const t = d.toString(); output += t; onChunk?.(t) })
    proc.stderr.on('data', (d: Buffer) => { stderrBuf += d.toString() })

    proc.on('close', (code) => {
      clearTimeout(timeout)
      if (/AuthError|No inference provider configured/i.test(stderrBuf)) {
        resolve({ ok: false, output, reason: 'hermes 未設定推理供應商（請先 `hermes model`）' })
        return
      }
      if (output.trim()) resolve({ ok: true, output: output.trim() })
      else resolve({ ok: false, output: '', reason: `hermes 無輸出（exit ${code}）：${stderrBuf.slice(0, 200)}` })
    })

    proc.on('error', (err) => {
      clearTimeout(timeout)
      resolve({ ok: false, output: '', reason: `hermes 啟動失敗：${err.message}` })
    })
  })
}

/**
 * Build the provisioning prompt that asks Hermes to stand up a Supabase project
 * via its logged-in browser session and write the credentials into the project's
 * .env.local. Designed to be hands-off *after* the one-time Supabase login.
 */
export function buildSupabaseProvisionPrompt(productName: string, projectDir: string): string {
  const envPath = path.join(projectDir, '.env.local')
  return `你有瀏覽器自動化能力，且瀏覽器已登入 Supabase（持久 profile）。請為一個叫「${productName}」的專案準備好 Supabase 資料庫，全程不要問我問題：

1. 開 https://supabase.com/dashboard，用已登入的 session。
2. 建立一個新專案（名稱：${productName}，地區選最近的，資料庫密碼自動產生並記下）。等專案 provision 完成（可能 1-2 分鐘）。
3. 到 Project Settings → API，複製 Project URL 和 anon public key。
4. 到 Project Settings → Database，複製 connection string（URI，含密碼）。
5. 把以下內容寫入檔案 ${envPath}（用 execute_code 寫檔）：
   NEXT_PUBLIC_SUPABASE_URL=<Project URL>
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   DATABASE_URL=<connection string>
6. 完成後回報一行：SUPABASE_READY: <Project URL>。若任何一步卡住（例如未登入、需要付費方案、出現驗證碼），回報：SUPABASE_BLOCKED: <原因>，不要捏造憑證。`
}
