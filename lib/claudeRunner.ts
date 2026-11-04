import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import os from 'os'

// Keep workspace OUTSIDE the project root so Turbopack's file watcher
// doesn't trigger HMR reloads every time an agent writes a file.
export const WORKSPACE = path.join(os.homedir(), '.ai-office-workspace')

const DEFAULT_WORKSPACE_MEMORY = `# AI Office 共用記憶

## 辦公室規範
- 代碼語言：TypeScript（首選），Python 可用於數據腳本
- UI 框架：Tailwind CSS + shadcn/ui
- 禁止硬編 API key，必須使用環境變數 + .env.example
- Next.js 專案必須 \`npm run build\` 0 error 才算完成
- 所有 preview.html 用 Tailwind CDN，不需本地打包
- 代碼風格：函數 ≤50 行，不 silent fail，不 mutation

## 技術棧偏好
（Memo 會在任務完成後更新）

## 本專案技術背景
（Memo 會在任務完成後更新）

## 已知用戶偏好
（Alex 會在對話中更新）
`

/** 確保 workspace 目錄和預設記憶存在 — 在 server 啟動時呼叫一次 */
export function initWorkspace(): void {
  if (!fs.existsSync(WORKSPACE)) fs.mkdirSync(WORKSPACE, { recursive: true })
  const memPath = path.join(WORKSPACE, 'CLAUDE.md')
  if (!fs.existsSync(memPath)) fs.writeFileSync(memPath, DEFAULT_WORKSPACE_MEMORY, 'utf-8')
  // Ensure all agent subdirectories exist upfront
  const agents = ['manager', 'coder', 'qa', 'designer', 'scribe', 'uxTester', 'researcher', 'devops', 'writer']
  for (const agent of agents) {
    const dir = path.join(WORKSPACE, agent)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  }
  // Ensure uploads directory exists
  const uploadsDir = path.join(WORKSPACE, 'uploads')
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true })
}

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RateLimitError'
  }
}

const RATE_LIMIT_PATTERN = /rate.?limit|429|overloaded|too many requests|quota exceeded/i

// Remove CLAUDECODE to allow nested Claude Code sessions
function safeEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  delete env.CLAUDECODE
  return env
}

export type OrchestratorEvent =
  | { type: 'agent_start'; agentId: string }
  | { type: 'agent_done'; agentId: string; output: string }
  | { type: 'text'; content: string }
  | { type: 'usage'; costUsd: number; inputTokens: number; outputTokens: number; cacheReadTokens: number }

const PLANNER_TIMEOUT = 60_000           // 60s — planner is just JSON classification
const ORCHESTRATOR_TIMEOUT = 30 * 60_000 // 30 min safety net — normally finishes much faster with max_turns
const AGENT_TIMEOUT = 5 * 60_000         // 5 min safety net per agent — max_turns should end it before this

/**
 * Lightweight planner: just classify the task and return JSON.
 * --max-turns 1 prevents tool exploration, --output-format json gives usage info.
 * 60s timeout instead of 8 minutes.
 */
/** Single planner attempt — returns raw output or null on timeout/failure */
function runPlannerOnce(
  prompt: string,
  cwd: string,
  onUsage?: (costUsd: number, inputTokens: number, outputTokens: number, cacheReadTokens: number) => void,
): Promise<string | null> {
  return new Promise((resolve) => {
    const proc = spawn('claude', [
      '-p', prompt,
      '--model', 'claude-haiku-4-5-20251001',
      '--max-turns', '1',
      '--output-format', 'json',
      '--dangerously-skip-permissions',
    ], { cwd, env: safeEnv(), stdio: ['ignore', 'pipe', 'pipe'] })

    const timeout = setTimeout(() => {
      proc.kill('SIGTERM')
      resolve(null)   // timeout → return null, let caller retry
    }, PLANNER_TIMEOUT)

    let output = ''
    proc.stdout.on('data', (data: Buffer) => { output += data.toString() })
    proc.stderr.on('data', () => { /* suppress */ })

    proc.on('close', () => {
      clearTimeout(timeout)
      try {
        const json = JSON.parse(output)
        if (onUsage && (json.usage || json.total_cost_usd)) {
          onUsage(
            json.total_cost_usd ?? 0,
            json.usage?.input_tokens ?? 0,
            json.usage?.output_tokens ?? 0,
            json.usage?.cache_read_input_tokens ?? 0,
          )
        }
        resolve((json.result ?? output.trim()) || null)
      } catch {
        resolve(output.trim() || null)
      }
    })

    proc.on('error', () => {
      clearTimeout(timeout)
      resolve(null)
    })
  })
}

/**
 * Lightweight planner: classify the task and return JSON.
 * Auto-retries once on timeout or empty output. Never returns a "say it again" cop-out.
 */
export async function runPlanner(
  prompt: string,
  cwd: string,
  onUsage?: (costUsd: number, inputTokens: number, outputTokens: number, cacheReadTokens: number) => void,
): Promise<string> {
  // Attempt 1
  const first = await runPlannerOnce(prompt, cwd, onUsage)
  if (first) return first

  // Attempt 2 — automatic retry
  const second = await runPlannerOnce(prompt, cwd, onUsage)
  if (second) return second

  // Both attempts failed — return a helpful fallback (confirm), never "say it again"
  return '{"confirm": true, "question": "不好意思，我剛沒接住。可以幫我描述一下你想做什麼嗎？例如目標、形式、或任何想法都行！"}'
}

const ARCHITECT_TIMEOUT = 5 * 60_000  // 5 min — architect 可能要讀既有檔案規劃

type UsageCb = (costUsd: number, inputTokens: number, outputTokens: number, cacheReadTokens: number) => void

interface ArchitectOpts {
  model?: string
  maxTurns?: number
  onUsage?: UsageCb
}

/** 單次 architect 嘗試 — 回原始輸出或 null（timeout/失敗） */
function runArchitectOnce(prompt: string, cwd: string, opts: ArchitectOpts): Promise<string | null> {
  const model = opts.model ?? 'claude-sonnet-4-6'
  const maxTurns = String(opts.maxTurns ?? 8)
  return new Promise((resolve) => {
    const proc = spawn('claude', [
      '-p', prompt,
      '--model', model,
      '--max-turns', maxTurns,
      '--output-format', 'json',
      '--dangerously-skip-permissions',
    ], { cwd, env: safeEnv(), stdio: ['ignore', 'pipe', 'pipe'] })

    const timeout = setTimeout(() => {
      proc.kill('SIGTERM')
      resolve(null)
    }, ARCHITECT_TIMEOUT)

    let output = ''
    proc.stdout.on('data', (data: Buffer) => { output += data.toString() })
    proc.stderr.on('data', () => { /* suppress */ })

    proc.on('close', () => {
      clearTimeout(timeout)
      try {
        const json = JSON.parse(output)
        if (opts.onUsage && (json.usage || json.total_cost_usd)) {
          opts.onUsage(
            json.total_cost_usd ?? 0,
            json.usage?.input_tokens ?? 0,
            json.usage?.output_tokens ?? 0,
            json.usage?.cache_read_input_tokens ?? 0,
          )
        }
        resolve((json.result ?? output.trim()) || null)
      } catch {
        resolve(output.trim() || null)
      }
    })

    proc.on('error', () => {
      clearTimeout(timeout)
      resolve(null)
    })
  })
}

/**
 * Architect / 里程碑拆解：產出結構化 JSON。
 * 用較強模型（預設 Sonnet）+ 較多 turns，可讀既有檔案。失敗自動重試一次。
 */
export async function runArchitect(prompt: string, cwd: string, opts: ArchitectOpts = {}): Promise<string> {
  const first = await runArchitectOnce(prompt, cwd, opts)
  if (first) return first
  const second = await runArchitectOnce(prompt, cwd, opts)
  return second ?? ''
}

export async function runOrchestrator(
  prompt: string,
  cwd: string,
  onEvent?: (event: OrchestratorEvent) => void,
  signal?: AbortSignal
): Promise<string> {
  return new Promise((resolve, reject) => {
    // Orchestrator is a COORDINATOR, not a worker — Haiku is enough for routing
    // Real work happens in sub-agents (Designer=Sonnet, Coder=Sonnet, QA=Sonnet)
    const proc = spawn('claude', [
      '-p', prompt,
      '--model', 'claude-haiku-4-5-20251001',
      '--output-format', 'stream-json',
      '--verbose',
      '--max-turns', '25',
      '--dangerously-skip-permissions',
    ], { cwd, env: safeEnv(), stdio: ['ignore', 'pipe', 'pipe'] })

    // Safety-net timeout: max_turns on sub-agents should finish well before this.
    // This only fires if something is truly stuck.
    const timeout = setTimeout(() => {
      proc.kill('SIGTERM')
      resolve('timeout: orchestrator safety limit reached')
    }, ORCHESTRATOR_TIMEOUT)

    signal?.addEventListener('abort', () => {
      clearTimeout(timeout)
      proc.kill('SIGTERM')
      resolve('aborted')
    })

    let lineBuffer = ''
    let finalResult = ''
    // Track tool_use_id → subagent_type so we can correlate tool results
    const toolUseToAgent = new Map<string, string>()

    const processLine = (line: string) => {
      if (!line.trim()) return
      let msg: Record<string, unknown>
      try { msg = JSON.parse(line) } catch { return }

      // Agent tool USE: extract subagent_type, emit agent_start
      if (msg.type === 'assistant') {
        const content = (msg.message as Record<string, unknown>)?.content as unknown[]
        if (Array.isArray(content)) {
          for (const block of content) {
            const b = block as Record<string, unknown>
            if (b.type === 'tool_use' && b.name === 'Agent') {
              const input = b.input as Record<string, unknown>
              const agentId = (input?.subagent_type as string) ?? ''
              // Only track/emit if we got a real subagent_type
              if (agentId) {
                toolUseToAgent.set(b.id as string, agentId)
                onEvent?.({ type: 'agent_start', agentId })
              }
            }
            // Orchestrator text (strip thinking blocks)
            if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) {
              onEvent?.({ type: 'text', content: b.text as string })
            }
          }
        }
      }

      // Tool RESULT: agent done, extract output
      if (msg.type === 'user') {
        const content = (msg.message as Record<string, unknown>)?.content as unknown[]
        if (Array.isArray(content)) {
          for (const block of content) {
            const b = block as Record<string, unknown>
            if (b.type === 'tool_result') {
              const agentId = toolUseToAgent.get(b.tool_use_id as string) ?? ''
              if (!agentId) continue  // skip tool results we can't attribute
              const blocks = b.content as { type: string; text?: string }[] | undefined
              const raw = (blocks ?? [])
                .filter(c => c.type === 'text' && c.text)
                .map(c => c.text!)
                .join('\n')
              // Strip internal agentId/usage metadata appended by Claude Code
              const output = raw
                .split('\n')
                .filter(l => !l.startsWith('agentId:') && !l.startsWith('<usage>') && !l.startsWith('</usage>'))
                .join('\n')
                .trim()
              onEvent?.({ type: 'agent_done', agentId, output })
            }
          }
        }
      }

      // Final result text + token usage
      if (msg.type === 'result' && typeof msg.result === 'string') {
        finalResult = msg.result as string
        const usage = msg.usage as Record<string, number> | undefined
        const costUsd = (msg.total_cost_usd as number) ?? 0
        if (usage || costUsd) {
          onEvent?.({
            type: 'usage',
            costUsd,
            inputTokens: usage?.input_tokens ?? 0,
            outputTokens: usage?.output_tokens ?? 0,
            cacheReadTokens: usage?.cache_read_input_tokens ?? 0,
          })
        }
      }
    }

    proc.stdout.on('data', (data: Buffer) => {
      lineBuffer += data.toString()
      const lines = lineBuffer.split('\n')
      lineBuffer = lines.pop() ?? ''
      for (const line of lines) processLine(line)
    })

    let stderrBuf = ''
    proc.stderr.on('data', (data: Buffer) => {
      stderrBuf += data.toString()
    })

    proc.on('close', () => {
      clearTimeout(timeout)
      if (lineBuffer.trim()) processLine(lineBuffer)
      // Detect rate limit from stderr when no useful result
      if (!finalResult && RATE_LIMIT_PATTERN.test(stderrBuf)) {
        reject(new RateLimitError(stderrBuf.slice(0, 300)))
        return
      }
      resolve(finalResult || 'done')
    })

    proc.on('error', (err) => {
      clearTimeout(timeout)
      reject(err)
    })
  })
}

export function ensureAgentDir(agentId: string): string {
  const dir = path.join(WORKSPACE, agentId)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * Smart truncation: split by ## sections, keep specs/prefs first,
 * truncate learning notes (oldest first) when over limit.
 */
function smartTruncateMemory(raw: string, maxChars: number): string {
  const sections = raw.split(/(?=^## )/m)
  const prioritized: string[] = []
  const learningNotes: string[] = []

  for (const section of sections) {
    const isLearning = /學習|筆記|log|記錄/.test(section.slice(0, 50))
    if (isLearning) {
      learningNotes.push(section)
    } else {
      prioritized.push(section)
    }
  }

  let result = prioritized.join('')
  // Add learning notes from newest (last) to oldest
  for (let i = learningNotes.length - 1; i >= 0; i--) {
    if (result.length + learningNotes[i].length > maxChars) break
    result += learningNotes[i]
  }

  if (result.length > maxChars) {
    result = result.slice(0, maxChars) + '\n\n…（記憶已截斷，完整版在 CLAUDE.md）'
  }

  return result
}

export async function runClaudeAgent(
  agentId: string,
  task: string,
  onChunk?: (text: string) => void,
  workDir?: string,
  model?: string
): Promise<string> {
  const agentDir = ensureAgentDir(agentId)
  const cwd = workDir ?? agentDir

  // Prepend agent's personal CLAUDE.md as context (capped at 3000 chars)
  const memoryPath = path.join(agentDir, 'CLAUDE.md')
  const MAX_MEMORY_CHARS = 3000
  const rawMemory = fs.existsSync(memoryPath)
    ? fs.readFileSync(memoryPath, 'utf-8').trim()
    : ''
  const memory = rawMemory.length > MAX_MEMORY_CHARS
    ? smartTruncateMemory(rawMemory, MAX_MEMORY_CHARS)
    : rawMemory

  // Inject shared office memory (capped at 500 chars)
  const sharedMemoryPath = path.join(WORKSPACE, 'CLAUDE.md')
  const MAX_SHARED_CHARS = 500
  const rawShared = fs.existsSync(sharedMemoryPath)
    ? fs.readFileSync(sharedMemoryPath, 'utf-8').trim()
    : ''
  const sharedMemory = rawShared.length > MAX_SHARED_CHARS
    ? rawShared.slice(0, MAX_SHARED_CHARS) + '\n…（共用記憶已截斷）'
    : rawShared

  const contextParts: string[] = []
  if (sharedMemory) contextParts.push(`## 辦公室共用知識\n${sharedMemory}`)
  if (memory) contextParts.push(`## 你的個人記憶\n${memory}`)

  const fullTask = contextParts.length > 0
    ? `以下是你的工作背景，請遵守：\n\n${contextParts.join('\n\n---\n\n')}\n\n---\n\n${task}`
    : task

  const spawnArgs = ['-p', fullTask, '--dangerously-skip-permissions']
  if (model) spawnArgs.push('--model', model)

  return new Promise((resolve, reject) => {
    const proc = spawn('claude', spawnArgs, {
      cwd,
      env: safeEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    // Safety-net: kill truly stuck agents. max_turns should end them well before this.
    const timeout = setTimeout(() => {
      proc.kill('SIGTERM')
      reject(new Error(`Agent ${agentId} safety timeout (${AGENT_TIMEOUT / 1000}s)`))
    }, AGENT_TIMEOUT)

    let output = ''

    proc.stdout.on('data', (data: Buffer) => {
      const text = data.toString()
      output += text
      onChunk?.(text)
    })

    let stderrBuf = ''
    proc.stderr.on('data', (data: Buffer) => {
      stderrBuf += data.toString()
    })

    proc.on('close', (code: number | null) => {
      clearTimeout(timeout)
      if (!output.trim() && RATE_LIMIT_PATTERN.test(stderrBuf)) {
        reject(new RateLimitError(stderrBuf.slice(0, 300)))
        return
      }
      if (output.length > 0) {
        resolve(output.trim())
      } else {
        reject(new Error(`Agent ${agentId} exited with code ${code} and no output`))
      }
    })

    proc.on('error', (err: Error) => {
      clearTimeout(timeout)
      reject(new Error(`Failed to spawn claude for ${agentId}: ${err.message}`))
    })
  })
}
