import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import { WORKSPACE } from './claudeRunner'

// Threshold in characters — only prune if memory exceeds this
const AGENT_THRESHOLD = 6000
const PERSONAL_THRESHOLD = 2000
const PRUNE_COOLDOWN_MS = 60 * 60 * 1000  // 1 hour — skip if pruned recently

// Simple in-memory lock to prevent concurrent prune of same file
const activePrunes = new Set<string>()
// Track last prune time per file to debounce
const lastPruneTime = new Map<string, number>()

function safeEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  delete env.CLAUDECODE
  return env
}

async function pruneFile(filePath: string, role: string, threshold: number): Promise<void> {
  if (!fs.existsSync(filePath)) return
  const content = fs.readFileSync(filePath, 'utf-8')
  if (content.length < threshold) return

  // Debounce: skip if this file was pruned recently
  const lastTime = lastPruneTime.get(filePath) ?? 0
  if (Date.now() - lastTime < PRUNE_COOLDOWN_MS) return

  // Lock: skip if another prune is already running for this file
  if (activePrunes.has(filePath)) return
  activePrunes.add(filePath)

  const prompt = `你是記憶整理工具。以下是「${role}」的工作記憶檔案。

請精簡這個檔案：
- ✅ 保留：工作規範、用戶偏好、重要決定、確認過的事實、關鍵背景
- ❌ 刪除：過時資訊、重複內容、不重要的細節、舊的對話片段
- 目標字數：壓縮至原文 40~60%
- 格式：維持 Markdown

⚠️ 直接輸出精簡後的完整檔案內容，不要加任何說明、前言或後記。

---
${content}`

  return new Promise((resolve) => {
    const proc = spawn('claude', [
      '-p', prompt,
      '--model', 'claude-haiku-4-5-20251001',
    ], {
      cwd: path.dirname(filePath),
      env: safeEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    // Timeout for pruning subprocess (60s max)
    const timeout = setTimeout(() => {
      proc.kill('SIGTERM')
      activePrunes.delete(filePath)
      resolve()
    }, 60_000)

    let output = ''
    proc.stdout.on('data', (d: Buffer) => { output += d.toString() })
    proc.on('close', () => {
      clearTimeout(timeout)
      activePrunes.delete(filePath)
      const trimmed = output.trim()
      // Only write back if we got a meaningful response (not empty/truncated)
      if (trimmed.length > 100 && trimmed.length < content.length) {
        // Atomic write: write to temp then rename to avoid partial writes
        const tmpPath = filePath + '.tmp'
        fs.writeFileSync(tmpPath, trimmed, 'utf-8')
        fs.renameSync(tmpPath, filePath)
        lastPruneTime.set(filePath, Date.now())
      }
      resolve()
    })
    proc.on('error', () => {
      clearTimeout(timeout)
      activePrunes.delete(filePath)
      resolve()
    })
  })
}

/** Prune one agent's CLAUDE.md if it's too long */
export async function pruneAgentMemory(agentId: string): Promise<void> {
  const memoryPath = path.join(WORKSPACE, agentId, 'CLAUDE.md')
  await pruneFile(memoryPath, agentId, AGENT_THRESHOLD)
}

/** Prune all personal assistant data files */
async function prunePersonalMemory(): Promise<void> {
  const dataDir = path.join(WORKSPACE, 'personal', 'data')
  if (!fs.existsSync(dataDir)) return

  const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.md'))
  for (const f of files) {
    const filePath = path.join(dataDir, f)
    await pruneFile(filePath, `個人助理/${f.replace('.md', '')}`, PERSONAL_THRESHOLD)
  }
}

/** Run full memory pruning for all agents — call fire-and-forget after task completion. */
export function pruneAllMemories(agentIds: string[]): void {
  const run = async () => {
    // Run sequentially to avoid spawning 9 Claude processes simultaneously
    for (const id of agentIds) {
      await pruneAgentMemory(id)
    }
  }
  run().catch(() => { /* non-critical, ignore errors */ })
}

/** Manual-only: prune personal assistant data. Call only when user explicitly requests. */
export { prunePersonalMemory }
