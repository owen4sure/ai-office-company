import { NextRequest } from 'next/server'
import path from 'path'
import fs from 'fs'
import { spawn } from 'child_process'
import { AgentId, AgentEvent, SubTask, UploadedFile, ProjectSpec } from '@/types'
import { runClaudeAgent, runOrchestrator, runPlanner, runArchitect, WORKSPACE, initWorkspace, RateLimitError } from '@/lib/claudeRunner'
import { appendFileContext } from '@/lib/fileUtils'

// Ensure workspace and default CLAUDE.md exist on first load
initWorkspace()
import { buildPlannerPrompt } from '@/lib/plannerPrompt'
import { buildBrainstormPrompt } from '@/lib/brainstormPrompt'
import { buildOrchestratorPrompt } from '@/lib/orchestratorPrompt'
import { buildArchitectPrompt } from '@/lib/architectPrompt'
import { hermesReadiness } from '@/lib/hermesRunner'
import { buildProjectFromArchitect, parseArchitectOutput, loadProjectFromDir, saveProject } from '@/lib/projectManager'
import { runSprintLoop, SprintDeps } from '@/lib/sprintLoop'
import { AGENT_FILE_TO_ID, agentBriefMessage } from '@/lib/agentMeta'
import { pruneAllMemories } from '@/lib/memoryPruner'
import { fetchUsageInternal } from '@/app/api/cc-usage/route'

export const maxDuration = 900  // 15 min — must cover full orchestration chain

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Copy .claude/ config (agents + permissions) to projectDir so the orchestrator
 * CLI finds agent definitions without running from the project root (which would
 * trigger Turbopack HMR on every file write).
 */
function copyClaudeConfig(projectDir: string): void {
  const claudeSource = path.join(process.cwd(), '.claude')
  if (!fs.existsSync(claudeSource)) return
  const claudeDest = path.join(projectDir, '.claude')
  fs.mkdirSync(claudeDest, { recursive: true })
  const agentsSource = path.join(claudeSource, 'agents')
  if (fs.existsSync(agentsSource)) {
    const agentsDest = path.join(claudeDest, 'agents')
    fs.mkdirSync(agentsDest, { recursive: true })
    for (const f of fs.readdirSync(agentsSource)) {
      if (f.endsWith('.md')) fs.copyFileSync(path.join(agentsSource, f), path.join(agentsDest, f))
    }
  }
  for (const f of ['settings.local.json', 'settings.json']) {
    const src = path.join(claudeSource, f)
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(claudeDest, f))
  }
}

/**
 * Git checkpoint: auto-commit project dir after each agent completes.
 * Lets user roll back if something breaks. Fire-and-forget, non-blocking.
 */
function gitCheckpoint(projectDir: string, agentId: string, message: string): void {
  const run = (cmd: string, args: string[]): Promise<void> => new Promise(resolve => {
    const p = spawn(cmd, args, { cwd: projectDir, stdio: 'ignore' })
    p.on('close', () => resolve())
    p.on('error', () => resolve())
    setTimeout(() => { p.kill('SIGTERM'); resolve() }, 10_000)
  })

  ;(async () => {
    try {
      // Init git if needed
      if (!fs.existsSync(path.join(projectDir, '.git'))) {
        await run('git', ['init', '-q'])
        // Ignore node_modules and build artifacts
        const gitignore = path.join(projectDir, '.gitignore')
        if (!fs.existsSync(gitignore)) {
          fs.writeFileSync(gitignore, 'node_modules\n.next\ndist\nbuild\n.env*\n')
        }
        await run('git', ['config', 'user.email', 'ai-office@local'])
        await run('git', ['config', 'user.name', 'AI Office'])
      }
      await run('git', ['add', '-A'])
      // commit only if there are staged changes
      const hasChanges = await new Promise<boolean>(resolve => {
        const p = spawn('git', ['diff', '--cached', '--quiet'], { cwd: projectDir, stdio: 'ignore' })
        p.on('close', (code) => resolve(code !== 0))
        p.on('error', () => resolve(false))
      })
      if (!hasChanges) return
      const cleanMsg = message.replace(/\n/g, ' ').slice(0, 80)
      await run('git', ['commit', '-q', '-m', `[${agentId}] ${cleanMsg}`])
    } catch { /* non-critical */ }
  })()
}

async function waitForQuotaRecovery(
  send: (event: Omit<AgentEvent, 'timestamp'>) => void,
  signal?: AbortSignal
): Promise<void> {
  const MAX_WAIT = 30 * 60_000   // max 30 minutes
  const POLL_INTERVAL = 60_000    // check every 60s
  const start = Date.now()

  while (Date.now() - start < MAX_WAIT) {
    if (signal?.aborted) throw new Error('aborted')

    const usage = await fetchUsageInternal()

    if (usage && usage.fiveHourPct < 90) return // quota recovered

    const resetsAt = usage?.fiveHourResetsAt
    send({
      type: 'status', from: 'manager' as AgentId, to: 'all',
      content: `💤 等待額度恢復中... 5h: ${usage?.fiveHourPct ?? '?'}%${resetsAt ? ` (預計 ${new Date(resetsAt).toLocaleTimeString('zh-TW')} 恢復)` : ''}`,
    })

    await sleep(POLL_INTERVAL)
  }
  throw new Error('等待額度恢復超時（30分鐘）')
}

const CLAUDE_AGENTS: AgentId[] = ['coder', 'qa', 'designer', 'scribe', 'uxTester', 'researcher', 'devops', 'writer']

// Model tiering: assign cheaper models to agents whose tasks don't require full Opus reasoning
// Scribe/Researcher/Writer = lightweight → Haiku; Designer/QA/UxTester/Devops → Sonnet; Coder → default (strongest)
const AGENT_MODELS: Partial<Record<AgentId, string>> = {
  scribe:     'claude-haiku-4-5-20251001',
  researcher: 'claude-haiku-4-5-20251001',
  writer:     'claude-haiku-4-5-20251001',
  qa:         'claude-sonnet-4-6',
  designer:   'claude-sonnet-4-6',
  uxTester:   'claude-sonnet-4-6',
  devops:     'claude-sonnet-4-6',
}

/** 任務完成後寫工作日誌，讓員工下次開工時記得做過什麼 */
async function writeTaskLog(
  task: string,
  steps: Array<{ agentId: AgentId; task: string; output: string; completedAt: number }>,
  projectDir: string,
  agentNames: Record<AgentId, string>,
) {
  const historyPath = path.join(WORKSPACE, 'task-history.md')
  const date = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
  const participants = [...new Set(steps.map(s => agentNames[s.agentId] ?? s.agentId))].join('、')
  const outcomes = steps
    .map(s => `  - ${agentNames[s.agentId] ?? s.agentId}：${s.output.slice(0, 120).replace(/\n/g, ' ')}`)
    .join('\n')

  const entry = `\n## ${date}\n**任務**：${task.slice(0, 150)}\n**參與**：${participants}\n**路徑**：${projectDir}\n**成果**：\n${outcomes || '  （無輸出）'}\n`

  // Prepend new entry (最新的在最前面)
  const existing = fs.existsSync(historyPath) ? fs.readFileSync(historyPath, 'utf-8') : '# AI Office 任務歷史\n'

  // Keep max 20 entries to prevent file bloat
  const header = '# AI Office 任務歷史\n'
  const entries = existing.replace(header, '').split('\n## ').filter(Boolean)
  const trimmed = entries.slice(0, 19).map(e => '\n## ' + e).join('')
  fs.writeFileSync(historyPath, header + entry + trimmed)
}

// Static introductions — zero tokens, instant display
const AGENT_INTROS: Record<string, string> = {
  coder: '嗨！我是 Dev，全端工程師 🛠 不管是前端 React、後端 API 還是資料庫，交給我就對了。我的原則：程式碼要能跑、要乾淨、build 必須 0 error。',
  designer: '你好～我是 Aria，UI/UX 設計師 🎨 我負責讓產品好看又好用。從配色、排版到互動動畫，我都會用 Tailwind + shadcn/ui 做出來，還會截圖讓你預覽。',
  qa: '哈囉，我是 Tester，QA 測試員 🔍 我會仔細審查每一行程式碼，找出 bug、安全漏洞和效能問題。有我在，品質不用擔心。',
  scribe: '嗨嗨，我是 Memo，文件管理員 📝 我負責記錄大家的工作成果、壓縮摘要、維護共用知識庫。辦公室的記憶就靠我了！',
  uxTester: '嗨！我是 Uma，UX 體驗測試員 📱 我會用瀏覽器實際操作產品，從一般用戶的角度測試好不好用、直不直覺、有沒有卡住的地方。',
  researcher: '你好，我是 Ray，技術研究員 🔬 需要查 API 文件、選技術方案、找最佳實踐，都是我的工作。我只做調研，不寫程式碼，確保建議精準。',
  devops: '嗨！我是 Dex，DevOps 工程師 🚀 部署到 Vercel、GitHub Pages、Railway 都交給我。CI/CD、Docker 設定也沒問題，確保你的產品順利上線。',
  writer: '你好～我是 Nova，內容寫手 ✍️ 網頁文案、產品描述、行銷文字我都寫。我的風格：簡潔有力，以用戶利益為導向，不堆砌功能。',
}

/** Derive a short, filesystem-safe slug from the task description for project directory naming */
function deriveProjectSlug(task: string): string {
  // Try to extract English keywords or transliterated words
  const cleaned = task
    .replace(/[\n\r]/g, ' ')
    .slice(0, 120)

  // Extract English words / alphanumeric sequences
  const enWords = cleaned.match(/[a-zA-Z][a-zA-Z0-9]*/g) ?? []

  if (enWords.length >= 2) {
    // Use first few meaningful English words
    const slug = enWords
      .filter(w => w.length > 1)
      .slice(0, 4)
      .join('-')
      .toLowerCase()
    if (slug.length >= 4) return slug
  }

  // Fallback: extract Chinese key phrases, convert to pinyin-like slug
  // Just use first 20 chars of task as-is (filesystem supports unicode)
  const chineseSlug = cleaned
    .replace(/[^\u4e00-\u9fff\w-]/g, '')
    .slice(0, 20)
    .trim()

  return chineseSlug || `task-${Date.now()}`
}

const VALID_AGENTS = new Set<string>(CLAUDE_AGENTS)

/** If agent returned JSON (e.g. due to stale memory instructions), extract the response text */
function extractTextFromReply(reply: string): string {
  const trimmed = reply.trim()
  // Quick check: if it doesn't look like JSON, return as-is
  if (!trimmed.startsWith('{') && !trimmed.startsWith('```')) return reply
  try {
    const cleaned = trimmed.replace(/```(?:json)?\s*/g, '').replace(/```/g, '').trim()
    const m = cleaned.match(/\{[\s\S]*\}/)
    if (m) {
      const obj = JSON.parse(m[0])
      if (typeof obj.response === 'string') return obj.response
    }
  } catch { /* not JSON, return original */ }
  return reply
}

export async function POST(req: NextRequest) {
  const { task: rawTask, agentNames, approvedTasks, files, approvedProject, resumeProjectDir } = await req.json() as {
    task: string
    agentNames: Record<AgentId, string>
    approvedTasks?: SubTask[]
    files?: UploadedFile[]
    approvedProject?: ProjectSpec     // 大專案 roadmap 通過審核 → 跑 sprint 迴圈
    resumeProjectDir?: string         // 從既有專案目錄續跑
  }
  const task = appendFileContext(rawTask, files)

  // Validate input: 一般任務需要 task；大專案分支用 approvedProject/resumeProjectDir
  const isProjectRun = Boolean(approvedProject || resumeProjectDir)
  if (!isProjectRun && !rawTask?.trim()) {
    return new Response(JSON.stringify({ error: 'Task is required' }), { status: 400 })
  }
  if (approvedTasks?.length) {
    const invalid = approvedTasks.filter(t => !VALID_AGENTS.has(t.agent as string))
    if (invalid.length > 0) {
      return new Response(JSON.stringify({ error: `Invalid agents: ${invalid.map(t => t.agent).join(', ')}` }), { status: 400 })
    }
  }

  const signal = req.signal

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: Omit<AgentEvent, 'timestamp'>) => {
        try {
          const data = `data: ${JSON.stringify({ ...event, timestamp: Date.now() })}\n\n`
          controller.enqueue(encoder.encode(data))
        } catch { /* client disconnected */ }
      }

      const emitStatus = (from: AgentId | 'manager', content: string) =>
        send({ type: 'status', from: from as AgentId, to: 'all', content })

      const emitMsg = (from: AgentId | 'manager', content: string) =>
        send({ type: 'message', from: from as AgentId, to: 'all', content })

      // Heartbeat: send SSE comment every 10s to keep proxies/ngrok from closing idle connections
      const heartbeat = setInterval(() => {
        try { controller.enqueue(encoder.encode(': heartbeat\n\n')) } catch { /* closed */ }
      }, 10_000)

      try {
        const managerName = agentNames.manager ?? 'Alex'

        // ── Phase S: Sprint loop (大專案 roadmap 已審核，或 resume 既有專案) ──
        if (isProjectRun) {
          let project = approvedProject ?? null
          if (!project && resumeProjectDir) {
            project = await loadProjectFromDir(resumeProjectDir)
            if (!project) {
              emitMsg('manager', `找不到專案大腦（${resumeProjectDir}/.ai-office-project.json），無法 resume。`)
              send({ type: 'complete', from: 'scribe', to: 'user', content: JSON.stringify([]) })
              return
            }
            emitMsg('manager', `📂 接續專案「${project.productName}」，從未完成的里程碑繼續。`)
          }

          if (project) {
            // Ensure projectDir + .claude config exist for the orchestrator CLI
            fs.mkdirSync(project.projectDir, { recursive: true })
            copyClaudeConfig(project.projectDir)

            const deps: SprintDeps = {
              agentNames,
              send,
              gitCheckpoint: (agentId, message) => gitCheckpoint(project!.projectDir, agentId, message),
              waitForQuota: () => waitForQuotaRecovery(send, signal),
              signal,
            }
            await runSprintLoop(project, deps)
            send({ type: 'complete', from: 'scribe', to: 'user',
              content: JSON.stringify({ projectDir: project.projectDir }) })
          }
          return
        }

        // ── Phase A: Planning (no approvedTasks) ──
        if (!approvedTasks?.length) {
          emitStatus('manager', `${managerName} 正在分析任務...`)

          // Load manager's personal memory (name of user, preferences, etc.)
          const managerMemoryPath = path.join(WORKSPACE, 'manager', 'CLAUDE.md')
          const managerMemory = fs.existsSync(managerMemoryPath)
            ? fs.readFileSync(managerMemoryPath, 'utf-8').trim() : ''
          const plannerPrompt = managerMemory
            ? `以下是你（Alex）記住的老闆資訊和個人記憶，回覆時請用上這些資訊：\n\n${managerMemory}\n\n---\n\n${buildPlannerPrompt(task)}`
            : buildPlannerPrompt(task)

          // Lightweight planner: --max-turns 1, 60s timeout, no verbose/stream-json.
          // Prevents Alex from exploring files and burning tokens on a simple JSON response.
          const plannerOut = await runPlanner(plannerPrompt, WORKSPACE, (costUsd, inputTokens, outputTokens, cacheReadTokens) => {
            if (costUsd > 0) {
              send({ type: 'token_usage', from: 'manager', to: 'user',
                content: JSON.stringify({ inputTokens, outputTokens, cacheReadTokens, costUsd }) })
            }
          })

          let parsed: {
            chat?: boolean; response?: string
            introduce?: boolean
            direct?: boolean
            confirm?: boolean; question?: string
            brainstorm?: boolean; topic?: string
            singleAgent?: boolean; agent?: AgentId
            tasks?: SubTask[]; planSummary?: string
            bigProject?: boolean; productName?: string; summary?: string
          } = {}
          try {
            // Strip markdown code fences before extracting JSON
            const cleanedOut = plannerOut.replace(/```(?:json)?\s*/g, '').replace(/```/g, '')
            const json = cleanedOut.match(/\{[\s\S]*\}/)
            if (json) parsed = JSON.parse(json[0])
          } catch { /* fallback */ }

          // If planner returned nothing useful, treat as confirm instead of blindly dispatching
          const hasIntent = parsed.direct || parsed.chat || parsed.introduce || parsed.confirm || parsed.brainstorm || parsed.singleAgent || parsed.tasks?.length || parsed.bigProject
          if (!hasIntent) {
            parsed = { confirm: true, question: '不好意思，我剛沒接住。可以幫我描述一下你想做什麼嗎？例如目標、形式、或任何想法都行！' }
          }

          if (parsed.bigProject) {
            // ── Phase P: Architect 產出 PRD + 架構 + 里程碑 backlog，emit roadmap 等審核 ──
            emitStatus('manager', `${managerName} 正在規劃專案藍圖（PRD、架構、里程碑）...`)

            // Create the project dir up-front so architect can read/write planning notes there
            const slug = deriveProjectSlug(parsed.productName ?? task)
            let projectDir = path.join(WORKSPACE, 'projects', slug)
            if (fs.existsSync(projectDir)) projectDir = `${projectDir}-${Date.now()}`
            fs.mkdirSync(projectDir, { recursive: true })

            const hermesReady = hermesReadiness().ready
            const architectRaw = await runArchitect(
              buildArchitectPrompt(task, { hermesReady }), projectDir,
              { model: 'claude-sonnet-4-6', maxTurns: 8, onUsage: (costUsd, inputTokens, outputTokens, cacheReadTokens) => {
                if (costUsd > 0) send({ type: 'token_usage', from: 'manager', to: 'user',
                  content: JSON.stringify({ inputTokens, outputTokens, cacheReadTokens, costUsd }) })
              } },
            )

            const architectOut = parseArchitectOutput(architectRaw)
            if (!architectOut) {
              emitMsg('manager', '規劃藍圖時沒接住結果，可以再描述一次你想做的產品嗎？（功能、目標用戶等）')
              send({ type: 'plan', from: 'manager', to: 'user', content: JSON.stringify({ confirm: true, question: '請再描述一次產品需求' }) })
            } else {
              const project = buildProjectFromArchitect(architectOut, task, projectDir)
              await saveProject(project)
              emitMsg('manager',
                `📐 專案藍圖完成！「${project.productName}」拆成 ${project.milestones.length} 個里程碑：\n${project.milestones.map((m, i) => `${i + 1}. ${m.title}`).join('\n')}\n\n確認後我就帶團隊一個一個蓋。`)
              send({ type: 'roadmap', from: 'manager', to: 'user', content: JSON.stringify(project) })
            }
          } else if (parsed.direct) {
            // Planner already generated the answer — use it directly (0 extra tokens)
            emitMsg('manager', parsed.response || '我理解你的問題，讓我想想...')
          } else if (parsed.chat) {
            // Use planner's pre-generated response directly (0 extra tokens)
            emitMsg('manager', parsed.response || '你好！有什麼需要幫忙的嗎？')
            // Fire-and-forget: save personal info to CLAUDE.md only when keywords detected
            if (/我叫|名字是|我是|偏好|喜歡|習慣|不要叫我|叫我/.test(task)) {
              const today = new Date().toLocaleDateString('zh-TW')
              runClaudeAgent('manager',
                `老闆剛說：${task}\n\n請用 Edit 工具在你的 CLAUDE.md「老闆資訊」區塊追加新資訊。不需要回覆。`,
                undefined, undefined, 'claude-haiku-4-5-20251001'
              ).catch(() => { /* non-critical */ })
            }
          } else if (parsed.introduce) {
            // Static introductions — 0 tokens, instant response
            emitMsg('manager', `好！讓大家來自我介紹一下 👋`)
            for (const agentId of CLAUDE_AGENTS) {
              const intro = AGENT_INTROS[agentId]
              if (intro) emitMsg(agentId, intro)
            }
          } else if (parsed.singleAgent && parsed.agent && VALID_AGENTS.has(parsed.agent)) {
            // 🏆 Single-agent fast path: skip orchestration, directly run one agent
            const agentId = parsed.agent
            const agentTask = (parsed as { task?: string }).task ?? task

            // Reuse project dir if task mentions one, else create a new one
            const existingMatch = task.match(/專案路徑[（(]請在此目錄(?:修改|繼續)[)）]：(.+?)(?:\n|$)/)
            const existingDir = existingMatch?.[1]?.trim()
            let workDir: string
            if (existingDir && fs.existsSync(existingDir)) {
              workDir = existingDir
            } else {
              const slug = deriveProjectSlug(task)
              workDir = path.join(WORKSPACE, 'projects', slug)
              if (fs.existsSync(workDir)) workDir = `${workDir}-${Date.now()}`
              fs.mkdirSync(workDir, { recursive: true })
            }

            emitStatus(agentId, `${agentNames[agentId] ?? agentId} 正在處理...`)
            send({
              type: 'task_assign', from: 'manager', to: 'all',
              content: `1. ${agentNames[agentId] ?? agentId}: ${agentTask}`,
            })

            try {
              const fullInstruction = `你正在專案目錄：${workDir}\n\n任務：${agentTask}\n\n⚠️ 重要：\n- 直接動手做，不要問問題\n- 涉及代碼修改請在完成後自己跑 \`npm run build\`（如果是 Next.js/Vite 專案）驗證\n- 完成後用一句話回報做了什麼`
              const output = await runClaudeAgent(
                agentId, fullInstruction, undefined, workDir, AGENT_MODELS[agentId]
              )
              emitMsg(agentId, agentBriefMessage(output))
              const step = { agentId, task: agentTask, output, completedAt: Date.now() }
              gitCheckpoint(workDir, agentId, agentBriefMessage(output))
              emitMsg('manager', `✅ 完成！\n${agentNames[agentId] ?? agentId}：${output.slice(0, 150).replace(/\n/g, ' ')}\n\n📁 專案路徑：${workDir}`)
              send({ type: 'complete', from: 'scribe', to: 'all', content: output.slice(0, 100) })
              send({ type: 'complete', from: 'scribe', to: 'user', content: JSON.stringify({ steps: [step], projectDir: workDir }) })
            } catch (err) {
              emitMsg('manager', `⚠️ 單人任務執行失敗：${err instanceof Error ? err.message : String(err)}`)
              send({ type: 'complete', from: 'scribe', to: 'all', content: '' })
              send({ type: 'complete', from: 'scribe', to: 'user', content: JSON.stringify([]) })
            }
            return
          } else if (parsed.confirm) {
            const question = parsed.question ?? '可以多說一點你想做什麼嗎？'
            emitMsg('manager', question)
            send({ type: 'plan', from: 'manager', to: 'user', content: JSON.stringify({ confirm: true, question }) })
          } else if (parsed.brainstorm) {
            emitStatus('manager', `${managerName} 召集團隊腦力激盪...`)

            const brainstormOut = await runPlanner(
              buildBrainstormPrompt(parsed.topic ?? task), WORKSPACE,
              (costUsd, inputTokens, outputTokens, cacheReadTokens) => {
                if (costUsd > 0) {
                  send({ type: 'token_usage', from: 'manager', to: 'user',
                    content: JSON.stringify({ inputTokens, outputTokens, cacheReadTokens, costUsd }) })
                }
              }
            )

            try {
              const cleanedBs = brainstormOut.replace(/```(?:json)?\s*/g, '').replace(/```/g, '')
              const jsonMatch = cleanedBs.match(/\{[\s\S]*\}/)
              if (!jsonMatch) throw new Error('No JSON found')
              const result = JSON.parse(jsonMatch[0]) as {
                agentIdeas: Record<string, string>
                proposals: Array<{ title: string; pitch: string; description: string; highlight: string; agents: string[]; complexity: string }>
              }

              // Emit each agent's idea as a message in public channel
              const agentIdMap: Record<string, AgentId> = {
                designer: 'designer', coder: 'coder', researcher: 'researcher', writer: 'writer',
              }
              for (const [key, idea] of Object.entries(result.agentIdeas)) {
                const agentId = agentIdMap[key]
                if (agentId && idea) {
                  emitMsg(agentId, idea)
                }
              }

              emitMsg('manager', '綜合大家的想法，我整理了幾個提案：')

              send({ type: 'plan', from: 'manager', to: 'user',
                content: JSON.stringify({ brainstorm: true, topic: parsed.topic ?? task, proposals: result.proposals })
              })
            } catch {
              // Fallback: brainstorm parse failed, show raw output
              emitMsg('manager', brainstormOut || '腦力激盪遇到問題，請再試一次。')
            }
          } else {
            // Real task: send plan for user confirmation
            const subTasks: SubTask[] = parsed.tasks?.length ? parsed.tasks : [
              { agent: 'designer', task, priority: 1 },
              { agent: 'coder', task, priority: 2 },
              { agent: 'qa', task, priority: 3 },
            ]
            const planSummary = parsed.planSummary
              ?? `我理解你要：${task.slice(0, 80)}。分派給 ${subTasks.map(t => agentNames[t.agent as AgentId] ?? t.agent).join(' → ')}。`
            emitMsg('manager',
              `📋 動工前先確認計劃：\n\n${planSummary}\n\n分派方式：\n${subTasks.map((t, i) =>
                `${i + 1}. ${agentNames[t.agent as AgentId] ?? t.agent}：${t.task}`).join('\n')}`)
            send({ type: 'plan', from: 'manager', to: 'user', content: JSON.stringify({ summary: planSummary, tasks: subTasks }) })
          }

          send({ type: 'complete', from: 'scribe', to: 'all', content: '' })
          send({ type: 'complete', from: 'scribe', to: 'user', content: JSON.stringify([]) })
          return
        }

        // ── Phase B: Orchestration (with approvedTasks) ──
        // Cleanup: remove project dirs older than 7 days
        const projectsRoot = path.join(WORKSPACE, 'projects')
        if (fs.existsSync(projectsRoot)) {
          const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
          try {
            for (const dir of fs.readdirSync(projectsRoot)) {
              const ts = parseInt(dir.replace('task-', ''))
              if (!isNaN(ts) && Date.now() - ts > MAX_AGE_MS) {
                fs.rmSync(path.join(projectsRoot, dir), { recursive: true, force: true })
              }
            }
          } catch { /* non-critical cleanup */ }
        }

        // Reuse existing projectDir if embedded in task text (revision/continue flow)
        const existingDirMatch = task.match(/專案路徑[（(]請在此目錄(?:修改|繼續)[)）]：(.+?)(?:\n|$)/)
        const existingDir = existingDirMatch?.[1]?.trim()
        let projectDir: string

        if (existingDir && fs.existsSync(existingDir)) {
          projectDir = existingDir
        } else {
          const slug = deriveProjectSlug(task)
          projectDir = path.join(WORKSPACE, 'projects', slug)
          // If slug already exists (same topic re-run), append timestamp
          if (fs.existsSync(projectDir)) {
            projectDir = `${projectDir}-${Date.now()}`
          }
          fs.mkdirSync(projectDir, { recursive: true })
        }

        // Write/update CLAUDE.md in project dir
        const globalMemoryPath = path.join(WORKSPACE, 'CLAUDE.md')
        const globalMemory = fs.existsSync(globalMemoryPath)
          ? fs.readFileSync(globalMemoryPath, 'utf-8') : ''
        fs.writeFileSync(path.join(projectDir, 'CLAUDE.md'),
          `${globalMemory}\n\n# 本次專案任務\n${task}\n\n# 開始時間\n${new Date().toLocaleString('zh-TW')}\n`)

        send({
          type: 'task_assign', from: 'manager', to: 'all',
          content: `分析完成，分派 ${approvedTasks.length} 個子任務：\n${approvedTasks.map((t, i) =>
            `${i + 1}. ${agentNames[t.agent as AgentId] ?? t.agent}: ${t.task}`).join('\n')}`,
        })

        let completeSent = false
        const collectedSteps: Array<{ agentId: AgentId; task: string; output: string; completedAt: number }> = []

        // Copy .claude/ config (agents + permissions) to projectDir so the
        // orchestrator CLI finds agent definitions without running from project root.
        copyClaudeConfig(projectDir)

        emitStatus('manager', `${managerName} 正在啟動 orchestrator，請稍候...`)

        const MAX_RATE_LIMIT_RETRIES = 3
        const MAX_INCOMPLETE_RETRIES = 2  // auto-continue when agents are missing
        let orchPrompt = buildOrchestratorPrompt(task, approvedTasks, projectDir)

        const onOrchestratorEvent = (event: import('@/lib/claudeRunner').OrchestratorEvent) => {
          if (event.type === 'agent_start') {
            const agentId = AGENT_FILE_TO_ID[event.agentId] ?? event.agentId as AgentId
            emitStatus(agentId, `${agentNames[agentId] ?? agentId} 開始工作...`)
          } else if (event.type === 'agent_done') {
            const agentId = AGENT_FILE_TO_ID[event.agentId] ?? event.agentId as AgentId
            if (event.output) {
              emitMsg(agentId, agentBriefMessage(event.output))
              const agentTask = approvedTasks.find(t => t.agent === agentId)?.task ?? ''
              collectedSteps.push({ agentId, task: agentTask, output: event.output, completedAt: Date.now() })
              // Git checkpoint: auto-commit so user can roll back
              gitCheckpoint(projectDir, agentId, agentBriefMessage(event.output))
            }
          } else if (event.type === 'usage' && event.costUsd > 0) {
            send({ type: 'token_usage', from: 'manager', to: 'user',
              content: JSON.stringify({ inputTokens: event.inputTokens, outputTokens: event.outputTokens, cacheReadTokens: event.cacheReadTokens, costUsd: event.costUsd }) })
          } else if (event.type === 'text') {
            const waveMatch = event.content.match(/\[WAVE:(\d+):(.+)\]/)
            if (waveMatch) {
              send({ type: 'checkpoint', from: 'manager', to: 'all',
                content: JSON.stringify({ wave: parseInt(waveMatch[1]), summary: waveMatch[2].trim() }) })
            }
            const cleanContent = event.content.replace(/\[WAVE:\d+:.+\]/g, '').trim()
            const completeMatch = cleanContent.match(/\[COMPLETE:(.+)\]/)
            const blockedMatch = cleanContent.match(/\[BLOCKED:(.+)\]/)
            if (completeMatch && !completeSent) {
              completeSent = true
              const orchSummary = completeMatch[1].trim()
              // Build brief per-agent summary from collected steps
              const agentBrief = collectedSteps
                .map(s => `• ${agentNames[s.agentId] ?? s.agentId}：${s.output.replace(/\n/g, ' ').slice(0, 80)}`)
                .join('\n')
              const fullSummary = agentBrief || orchSummary
              send({ type: 'complete', from: 'scribe', to: 'all', content: fullSummary })
              emitMsg('manager', `✅ 全部完成！\n${agentBrief || orchSummary}\n\n📁 專案路徑：${projectDir}`)
              send({ type: 'complete', from: 'scribe', to: 'user', content: JSON.stringify({ steps: collectedSteps, projectDir }) })
            } else if (blockedMatch) {
              // Log blocked info as status instead of intrusive modal
              emitMsg('manager', `⚠️ ${managerName}：${blockedMatch[1]}`)
            } else if (cleanContent) {
              emitStatus('manager', cleanContent)
            }
          }
        }

        // Retry wrapper: handles both rate limits AND incomplete orchestration runs
        for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
        try {
        await runOrchestrator(orchPrompt, projectDir, onOrchestratorEvent, signal)
        break // orchestrator finished successfully, exit retry loop
        } catch (err) {
          if (err instanceof RateLimitError && attempt < MAX_RATE_LIMIT_RETRIES) {
            emitMsg('manager', '⏸ 額度到了，團隊先休息一下...')
            send({ type: 'paused', from: 'manager' as AgentId, to: 'all', content: '額度限制，等待恢復中' })

            await waitForQuotaRecovery(send, signal)

            send({ type: 'resumed', from: 'manager' as AgentId, to: 'all', content: '額度恢復，繼續工作！' })
            emitMsg('manager', '☕ 額度恢復了！繼續工作...')

            // Build continuation prompt with context of what's already done
            const completedSummary = collectedSteps.length > 0
              ? collectedSteps.map(s => `${agentNames[s.agentId] ?? s.agentId}: ${s.output.slice(0, 200)}`).join('\n')
              : ''
            const completedAgentIds = new Set(collectedSteps.map(s => s.agentId))
            const remainingTasks = approvedTasks.filter(t => !completedAgentIds.has(t.agent as AgentId))

            if (remainingTasks.length === 0) {
              emitMsg('manager', '✅ 其實剛才已經全部做完了！')
              break
            }

            const continuationContext = completedSummary
              ? `\n\n以下員工已經完成了工作（不需要重做）：\n${completedSummary}\n\n請只處理剩餘未完成的任務。`
              : ''
            orchPrompt = buildOrchestratorPrompt(
              task + continuationContext,
              remainingTasks,
              projectDir
            )
            continue
          }
          throw err // non-rate-limit error or retries exhausted
        }
        } // end retry loop

        // Auto-continue: if agents are missing, retry with remaining tasks automatically
        // No blocked dialog — the system handles it silently
        for (let incAttempt = 0; incAttempt < MAX_INCOMPLETE_RETRIES && !completeSent; incAttempt++) {
          const completedAgents = new Set(collectedSteps.map(s => s.agentId))
          const requiredAgents = approvedTasks
            .filter(t => t.agent !== 'scribe')
            .map(t => t.agent)
          const missingAgents = requiredAgents.filter(a => !completedAgents.has(a as AgentId))

          if (missingAgents.length === 0) break // all done

          const missingNames = missingAgents.map(a => agentNames[a as AgentId] ?? a).join('、')
          emitMsg('manager', `⏳ ${missingNames} 還沒完成，自動繼續第 ${incAttempt + 1} 輪...`)

          const completedSummary = collectedSteps
            .map(s => `${agentNames[s.agentId] ?? s.agentId}: ${s.output.slice(0, 200)}`)
            .join('\n')
          const remainingTasks = approvedTasks.filter(t => !completedAgents.has(t.agent as AgentId))
          const continuationContext = `\n\n以下員工已經完成了工作（不需要重做）：\n${completedSummary}\n\n請只處理剩餘未完成的任務。`

          orchPrompt = buildOrchestratorPrompt(task + continuationContext, remainingTasks, projectDir)

          try {
            await runOrchestrator(orchPrompt, projectDir, onOrchestratorEvent, signal)
          } catch (err) {
            if (err instanceof RateLimitError) {
              emitMsg('manager', '⏸ 額度到了，團隊先休息一下...')
              send({ type: 'paused', from: 'manager' as AgentId, to: 'all', content: '額度限制，等待恢復中' })
              await waitForQuotaRecovery(send, signal)
              send({ type: 'resumed', from: 'manager' as AgentId, to: 'all', content: '額度恢復，繼續工作！' })
              emitMsg('manager', '☕ 額度恢復了！繼續工作...')
              // Retry this incomplete attempt again
              continue
            }
            // Non-rate-limit error during auto-continue — stop gracefully
            emitMsg('manager', `⚠️ 自動繼續時出錯：${err instanceof Error ? err.message : String(err)}`)
            break
          }
        }

        // Final completion check
        if (!completeSent) {
          const completedAgents = new Set(collectedSteps.map(s => s.agentId))
          const requiredAgents = approvedTasks
            .filter(t => t.agent !== 'scribe')
            .map(t => t.agent)
          const missingAgents = requiredAgents.filter(a => !completedAgents.has(a as AgentId))

          // Build a brief summary from what each agent actually did
          const briefSummary = collectedSteps
            .map(s => `• ${agentNames[s.agentId] ?? s.agentId}：${s.output.replace(/\n/g, ' ').slice(0, 80)}`)
            .join('\n')

          if (missingAgents.length > 0 && collectedSteps.length > 0) {
            // Partial completion — show what's done + who's missing
            const missingNames = missingAgents.map(a => agentNames[a as AgentId] ?? a).join('、')
            emitMsg('manager', `⚠️ ${managerName}：${missingNames} 未能完成，已完成的部分：\n${briefSummary}\n\n你可以選擇繼續跑剩下的。`)
            send({ type: 'complete', from: 'scribe', to: 'all', content: `partial:${missingNames}` })
            send({ type: 'complete', from: 'scribe', to: 'user', content: JSON.stringify({ steps: collectedSteps, projectDir }) })
          } else {
            // All agents ran — generate completion summary
            const summary = briefSummary || '所有任務已執行完畢'
            emitMsg('manager', `✅ 全部完成！\n${summary}\n\n📁 專案路徑：${projectDir}`)
            send({ type: 'complete', from: 'scribe', to: 'all', content: summary })
            send({ type: 'complete', from: 'scribe', to: 'user', content: JSON.stringify({ steps: collectedSteps, projectDir }) })
          }
        }

        // Fire-and-forget: write task log to workspace so agents remember past work
        writeTaskLog(task, collectedSteps, projectDir, agentNames).catch(() => { /* non-critical */ })

        // Fire-and-forget: prune agent memories if they've grown too large
        pruneAllMemories(['manager', 'coder', 'qa', 'designer', 'scribe', 'uxTester', 'researcher', 'devops', 'writer'])

      } catch (err) {
        send({
          type: 'error', from: 'manager', to: 'all',
          content: `❌ 錯誤: ${err instanceof Error ? err.message : String(err)}`,
        })
      } finally {
        clearInterval(heartbeat)
        try { controller.close() } catch { /* already closed */ }
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  })
}
