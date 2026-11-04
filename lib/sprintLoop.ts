import { ProjectSpec, AgentId, AgentEvent, SubTask, AgentStep } from '@/types'
import { runOrchestrator, runArchitect, RateLimitError, OrchestratorEvent } from './claudeRunner'
import { buildOrchestratorPrompt } from './orchestratorPrompt'
import { buildMilestoneDecompositionPrompt, parseMilestoneTasks } from './milestonePrompt'
import {
  saveProject, updateMilestone, nextRunnableMilestone,
  projectProgress, isProjectComplete,
} from './projectManager'
import { AGENT_FILE_TO_ID, agentBriefMessage } from './agentMeta'
import { runHermesAgent, hermesReadiness, buildSupabaseProvisionPrompt } from './hermesRunner'

type Send = (event: Omit<AgentEvent, 'timestamp'>) => void

export interface SprintDeps {
  agentNames: Record<AgentId, string>
  send: Send
  /** auto-commit projectDir so user can roll back; fire-and-forget */
  gitCheckpoint: (agentId: string, message: string) => void
  /** block until API quota recovers (throws on timeout/abort) */
  waitForQuota: () => Promise<void>
  signal?: AbortSignal
}

interface MilestoneResult {
  completed: boolean
  steps: AgentStep[]
  reason?: string
}

const MAX_RATE_LIMIT_RETRIES = 3

/**
 * Build the orchestrator task text for one milestone.
 * Always embeds the project dir with the "continue in this dir" marker so the
 * existing reuse-projectDir logic keeps everything in one growing codebase.
 */
function milestoneTaskText(project: ProjectSpec, m: ProjectSpec['milestones'][number]): string {
  return [
    `# 里程碑：${m.title}`,
    m.description,
    '',
    '## 驗收標準',
    m.acceptanceCriteria.map(c => `- ${c}`).join('\n'),
    '',
    `## 技術架構（必須遵守）`,
    project.architecture,
    '',
    `專案路徑（請在此目錄繼續，不要建新目錄）：${project.projectDir}`,
  ].join('\n')
}

/**
 * Run a single milestone through the existing orchestrator engine.
 * Reuses runOrchestrator + rate-limit retry, collects agent steps, and
 * detects [BLOCKED:] markers. Returns completion verdict + collected steps.
 */
async function runMilestone(
  taskText: string,
  subTasks: SubTask[],
  projectDir: string,
  deps: SprintDeps,
): Promise<MilestoneResult> {
  const { agentNames, send, gitCheckpoint, waitForQuota, signal } = deps
  const collectedSteps: AgentStep[] = []
  let blockedReason: string | undefined

  const emitStatus = (from: AgentId, content: string) =>
    send({ type: 'status', from, to: 'all', content })
  const emitMsg = (from: AgentId, content: string) =>
    send({ type: 'message', from, to: 'all', content })

  const onEvent = (event: OrchestratorEvent) => {
    if (event.type === 'agent_start') {
      const agentId = AGENT_FILE_TO_ID[event.agentId] ?? (event.agentId as AgentId)
      emitStatus(agentId, `${agentNames[agentId] ?? agentId} 開始工作...`)
    } else if (event.type === 'agent_done') {
      const agentId = AGENT_FILE_TO_ID[event.agentId] ?? (event.agentId as AgentId)
      if (event.output) {
        const brief = agentBriefMessage(event.output)
        emitMsg(agentId, brief)
        const agentTask = subTasks.find(t => t.agent === agentId)?.task ?? ''
        collectedSteps.push({ agentId, task: agentTask, output: event.output, completedAt: Date.now() })
        gitCheckpoint(agentId, brief)
      }
    } else if (event.type === 'usage' && event.costUsd > 0) {
      send({
        type: 'token_usage', from: 'manager', to: 'user',
        content: JSON.stringify({
          inputTokens: event.inputTokens, outputTokens: event.outputTokens,
          cacheReadTokens: event.cacheReadTokens, costUsd: event.costUsd,
        }),
      })
    } else if (event.type === 'text') {
      const cleanContent = event.content.replace(/\[WAVE:\d+:.+\]/g, '').trim()
      const blockedMatch = cleanContent.match(/\[BLOCKED:(.+)\]/)
      if (blockedMatch) {
        blockedReason = blockedMatch[1].trim()
      } else if (cleanContent && !/\[COMPLETE:/.test(cleanContent)) {
        emitStatus('manager', cleanContent)
      }
    }
  }

  let orchPrompt = buildOrchestratorPrompt(taskText, subTasks, projectDir)

  for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
    if (signal?.aborted) return { completed: false, steps: collectedSteps, reason: 'aborted' }
    try {
      await runOrchestrator(orchPrompt, projectDir, onEvent, signal)
      break
    } catch (err) {
      if (err instanceof RateLimitError && attempt < MAX_RATE_LIMIT_RETRIES) {
        send({ type: 'paused', from: 'manager', to: 'all', content: '額度限制，等待恢復中' })
        await waitForQuota()
        send({ type: 'resumed', from: 'manager', to: 'all', content: '額度恢復，繼續工作！' })

        // Continue with only the agents that haven't produced output yet
        const doneAgents = new Set(collectedSteps.map(s => s.agentId))
        const remaining = subTasks.filter(t => !doneAgents.has(t.agent as AgentId))
        if (remaining.length === 0) break
        const completedSummary = collectedSteps
          .map(s => `${agentNames[s.agentId] ?? s.agentId}: ${s.output.slice(0, 200)}`)
          .join('\n')
        orchPrompt = buildOrchestratorPrompt(
          `${taskText}\n\n以下員工已完成（不要重做）：\n${completedSummary}\n\n請只處理剩餘任務。`,
          remaining, projectDir,
        )
        continue
      }
      return { completed: false, steps: collectedSteps, reason: err instanceof Error ? err.message : String(err) }
    }
  }

  if (blockedReason) return { completed: false, steps: collectedSteps, reason: blockedReason }

  // Completion check: every non-scribe agent in the plan must have produced output
  const completedAgents = new Set(collectedSteps.map(s => s.agentId))
  const required = subTasks.filter(t => t.agent !== 'scribe').map(t => t.agent)
  const missing = required.filter(a => !completedAgents.has(a as AgentId))
  if (missing.length > 0 && collectedSteps.length === 0) {
    return { completed: false, steps: collectedSteps, reason: `沒有任何員工產出（缺：${missing.map(a => agentNames[a as AgentId] ?? a).join('、')}）` }
  }
  return { completed: true, steps: collectedSteps }
}

/**
 * Outer sprint loop: drive a project milestone-by-milestone in dependency order.
 * Each milestone is decomposed into subtasks then built by the existing
 * orchestrator engine in the same projectDir. State is persisted after every
 * milestone so the project can be resumed across sessions.
 */
export async function runSprintLoop(initial: ProjectSpec, deps: SprintDeps): Promise<void> {
  const { agentNames, send, gitCheckpoint, signal } = deps
  const emitMsg = (from: AgentId, content: string) =>
    send({ type: 'message', from, to: 'all', content })

  let project = await saveProject({ ...initial, status: 'building' })

  // Guard against runaway loops (e.g. malformed dependsOn). Bounded by milestone count + slack.
  const maxIterations = project.milestones.length + 3

  for (let guard = 0; guard < maxIterations; guard++) {
    if (signal?.aborted) return
    const milestone = nextRunnableMilestone(project)
    if (!milestone) break

    project = await saveProject(updateMilestone(project, milestone.id, { status: 'building' }))
    send({ type: 'milestone_start', from: 'manager', to: 'all',
      content: JSON.stringify({ id: milestone.id, title: milestone.title }) })
    emitMsg('manager', `🏗 開始里程碑：${milestone.title}`)

    // Provisioning gate: delegate external DB setup to Hermes (browser automation)
    if (milestone.provision === 'supabase') {
      const readiness = hermesReadiness()
      if (!readiness.ready) {
        const reason = `需要 Supabase 但 Hermes 未就緒（${readiness.reason ?? '未設定'}）。請先 \`hermes model\` 並在 Hermes 瀏覽器登入 Supabase，或改用 SQLite 重新規劃。`
        project = await saveProject({
          ...updateMilestone(project, milestone.id, { status: 'blocked', blockedReason: reason }),
          status: 'error',
        })
        send({ type: 'blocked', from: 'manager', to: 'all',
          content: JSON.stringify({ id: milestone.id, title: milestone.title, reason }) })
        emitMsg('manager', `⚠️ ${reason}`)
        return
      }
      emitMsg('manager', `🌐 委派 Hermes 自動建立 Supabase 專案（瀏覽器自動化）...`)
      const provResult = await runHermesAgent(
        buildSupabaseProvisionPrompt(project.productName, project.projectDir),
        project.projectDir,
      )
      const blockedMatch = provResult.output.match(/SUPABASE_BLOCKED:\s*(.+)/)
      if (!provResult.ok || blockedMatch) {
        const reason = blockedMatch?.[1]?.trim() ?? provResult.reason ?? 'Hermes 建立 Supabase 失敗'
        project = await saveProject({
          ...updateMilestone(project, milestone.id, { status: 'blocked', blockedReason: reason }),
          status: 'error',
        })
        send({ type: 'blocked', from: 'manager', to: 'all',
          content: JSON.stringify({ id: milestone.id, title: milestone.title, reason }) })
        emitMsg('manager', `⚠️ Hermes 建立 Supabase 卡住：${reason}`)
        return
      }
      emitMsg('manager', `✅ Hermes 已建好 Supabase 並寫入 .env.local，繼續施工。`)
    }

    // Decompose this milestone into agent subtasks
    const decompRaw = await runArchitect(
      buildMilestoneDecompositionPrompt(project, milestone),
      project.projectDir,
      { model: 'claude-sonnet-4-6', maxTurns: 4 },
    )
    const subTasks = parseMilestoneTasks(decompRaw, milestone.description)
    project = await saveProject(updateMilestone(project, milestone.id, { subTasks }))
    send({ type: 'task_assign', from: 'manager', to: 'all',
      content: `分派 ${subTasks.length} 個任務：\n${subTasks.map((t, i) => `${i + 1}. ${agentNames[t.agent] ?? t.agent}: ${t.task}`).join('\n')}` })

    // Build it
    const result = await runMilestone(milestoneTaskText(project, milestone), subTasks, project.projectDir, deps)

    if (result.completed) {
      project = await saveProject(updateMilestone(project, milestone.id, { status: 'done', completedSteps: result.steps }))
      gitCheckpoint('manager', `milestone done: ${milestone.title}`)
      const prog = projectProgress(project)
      send({ type: 'milestone_done', from: 'scribe', to: 'all',
        content: JSON.stringify({ id: milestone.id, title: milestone.title, steps: result.steps }) })
      send({ type: 'project_progress', from: 'manager', to: 'user',
        content: JSON.stringify({ done: prog.done, total: prog.total, projectDir: project.projectDir }) })
      emitMsg('manager', `✅ 里程碑完成：${milestone.title}（${prog.done}/${prog.total}）`)
    } else {
      project = await saveProject({
        ...updateMilestone(project, milestone.id, {
          status: 'blocked', blockedReason: result.reason, completedSteps: result.steps,
        }),
        status: 'error',
      })
      send({ type: 'blocked', from: 'manager', to: 'all',
        content: JSON.stringify({ id: milestone.id, title: milestone.title, reason: result.reason }) })
      emitMsg('manager', `⚠️ 里程碑卡住：${milestone.title}\n原因：${result.reason ?? '未知'}\n已停在這裡，你可以給指引後 resume。`)
      return
    }
  }

  if (isProjectComplete(project)) {
    project = await saveProject({ ...project, status: 'completed' })
    send({ type: 'project_complete', from: 'manager', to: 'user',
      content: JSON.stringify({ productName: project.productName, projectDir: project.projectDir, milestones: project.milestones.length }) })
    emitMsg('manager', `🎉 專案「${project.productName}」全部里程碑完成！\n📁 ${project.projectDir}`)
  } else {
    await saveProject({ ...project, status: 'paused' })
    emitMsg('manager', `專案暫停：目前沒有可執行的里程碑（請檢查里程碑依賴是否有循環）。`)
  }
}
