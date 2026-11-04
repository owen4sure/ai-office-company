'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { AgentId, AgentState, AgentEvent, TaskState, AgentStep, SubTask, TokenRecord, DmChatMessage, UploadedFile, BrainstormProposal, ProjectSpec, MilestoneStatus } from '@/types'
import { AGENT_CONFIGS, getAgentNames, saveAgentNames } from '@/constants/agentConfig'
import PublicChannel from '@/components/Chat/PublicChannel'
import DMPanel from '@/components/Chat/DMPanel'
import TaskPanel from '@/components/TaskPanel'
import PersonalAssistant from '@/components/Personal/PersonalAssistant'
import FileManager from '@/components/FileManager'
import WallMonitor from '@/components/Office/WallMonitor'
import AgentLabels from '@/components/Office/AgentLabels'
import Roadmap from '@/components/Project/Roadmap'
import { saveTokenRecord } from '@/lib/tokenTracker'

const OfficeCanvas = dynamic(() => import('@/components/Office/OfficeCanvas'), { ssr: false })

type AgentStates = Record<AgentId, AgentState>

const DEFAULT_STATES: AgentStates = {
  manager: 'idle', coder: 'idle', qa: 'idle',
  designer: 'idle', scribe: 'idle', uxTester: 'idle',
  researcher: 'idle', devops: 'idle', writer: 'idle',
}

interface SpeechBubble {
  agentId: AgentId
  text: string
  expiresAt: number
}

export default function Home() {
  const [agentNames, setAgentNames] = useState<Record<AgentId, string>>({
    manager: 'Alex', coder: 'Dev', qa: 'Tester',
    designer: 'Aria', scribe: 'Memo', uxTester: 'Uma',
    researcher: 'Ray', devops: 'Dex', writer: 'Nova',
  })
  const [agentStates, setAgentStates] = useState<AgentStates>(DEFAULT_STATES)
  const [speechBubbles, setSpeechBubbles] = useState<SpeechBubble[]>([])
  const [events, setEvents] = useState<AgentEvent[]>([])
  const [taskState, setTaskState] = useState<TaskState | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [currentTaskId] = useState<string | null>(null)
  const [dmAgent, setDmAgent] = useState<AgentId | null>(null)
  const [dmHistories, setDmHistories] = useState<Partial<Record<AgentId, DmChatMessage[]>>>({})
  const [planDiscussionContext, setPlanDiscussionContext] = useState<string | null>(null)
  const [latestSummary, setLatestSummary] = useState('')
  const [clearing, setClearing] = useState(false)
  const [blockedReport, setBlockedReport] = useState<string | null>(null)
  const [blockedInput, setBlockedInput] = useState('')
  const [checkpoint, setCheckpoint] = useState<{ wave: number; summary: string } | null>(null)
  const [interventionInput, setInterventionInput] = useState('')
  const [showIntervention, setShowIntervention] = useState(false)
  const [quotaStatus, setQuotaStatus] = useState<string | null>(null)
  const [showTaskPanel, setShowTaskPanel] = useState(false)
  const [showFileManager, setShowFileManager] = useState(false)
  const [paOpen, setPaOpen] = useState(false)
  const [postDiscussionTask, setPostDiscussionTask] = useState<string | null>(null)
  const [pendingPlan, setPendingPlan] = useState<{ summary: string; tasks: SubTask[]; confirmQuestion?: string; brainstormProposals?: BrainstormProposal[]; brainstormTopic?: string } | null>(null)
  const [project, setProject] = useState<ProjectSpec | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const isRunningRef = useRef(false)
  const [taskPanelWidth, setTaskPanelWidth] = useState(320)
  const [bottomHeight, setBottomHeight] = useState(360)
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null)
  const vDragRef = useRef<{ startY: number; startHeight: number } | null>(null)

  const clearChannel = useCallback(async () => {
    if (clearing || isRunning || events.length === 0) return
    setClearing(true)
    try {
      const conversation = events
        .filter(e => e.type === 'message' || e.type === 'task_assign' || e.type === 'complete')
        .map(e => `[${agentNames[e.from as AgentId] ?? e.from}] ${e.content}`)
        .join('\n\n')

      const res = await fetch('/api/dm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: 'archive',
          agentId: 'scribe',
          message: `請為以下對話做一份完整摘要，保留所有重要資訊、決策、程式碼片段：\n\n${conversation}`,
          agentNames,
          summary: latestSummary,
        }),
      })

      // Read full SSE stream to get complete response
      let fullResponse = ''
      if (res.body) {
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const parts = buffer.split('\n\n')
          buffer = parts.pop() ?? ''
          for (const part of parts) {
            const line = part.replace(/^data: /, '').trim()
            if (!line) continue
            try {
              const data = JSON.parse(line)
              if (data.chunk) fullResponse += data.chunk
            } catch { /* skip */ }
          }
        }
      }

      const key = 'ai-office-archives'
      const existing = JSON.parse(localStorage.getItem(key) ?? '[]')
      existing.unshift({
        id: Date.now(),
        savedAt: new Date().toLocaleString('zh-TW'),
        summary: fullResponse || '（無摘要）',
        messageCount: events.length,
      })
      localStorage.setItem(key, JSON.stringify(existing.slice(0, 20)))

      setEvents([])
      setTaskState(null)
      setLatestSummary('')
    } finally {
      setClearing(false)
    }
  }, [clearing, isRunning, events, agentNames, latestSummary])

  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    setAgentNames(getAgentNames())
    // Restore state from sessionStorage after mount (avoids hydration mismatch)
    try {
      const savedEvents = sessionStorage.getItem('ai-office-events')
      if (savedEvents) setEvents(JSON.parse(savedEvents))
    } catch { /* ignore */ }
    try {
      const savedTask = sessionStorage.getItem('ai-office-taskState')
      if (savedTask) setTaskState(JSON.parse(savedTask))
    } catch { /* ignore */ }
    setIsRunning(sessionStorage.getItem('ai-office-running') === 'true')
    setHydrated(true)
  }, [])

  // Persist critical state to sessionStorage so page refresh doesn't lose progress
  // Skip first render (before hydration) to avoid overwriting stored values with defaults
  useEffect(() => {
    if (hydrated) sessionStorage.setItem('ai-office-events', JSON.stringify(events))
  }, [events, hydrated])
  useEffect(() => {
    if (hydrated) sessionStorage.setItem('ai-office-taskState', JSON.stringify(taskState))
  }, [taskState, hydrated])
  useEffect(() => {
    isRunningRef.current = isRunning
    if (hydrated) sessionStorage.setItem('ai-office-running', isRunning ? 'true' : 'false')
  }, [isRunning, hydrated])

  const setAgent = useCallback((id: AgentId, state: AgentState) => {
    setAgentStates(prev => ({ ...prev, [id]: state }))
  }, [])

  const addBubble = useCallback((agentId: AgentId, text: string) => {
    setSpeechBubbles(prev => [
      ...prev.filter(b => b.agentId !== agentId),
      { agentId, text: text.slice(0, 100), expiresAt: Date.now() + 5000 },
    ])
  }, [])

  const handleEvent = useCallback((event: AgentEvent) => {
    // Token usage — save to localStorage for historical tracking
    if (event.type === 'token_usage') {
      try {
        const record: TokenRecord = { ...JSON.parse(event.content), timestamp: event.timestamp }
        saveTokenRecord(record)
      } catch { /* ignore malformed */ }
      return
    }

    // Plan confirmation event — store for TaskPanel confirm UI
    if (event.type === 'plan') {
      try {
        const plan = JSON.parse(event.content) as {
          confirm?: boolean; question?: string
          brainstorm?: boolean; topic?: string; proposals?: BrainstormProposal[]
          summary?: string; tasks?: SubTask[]
        }
        if (plan.confirm) {
          setPendingPlan({ summary: '', tasks: [], confirmQuestion: plan.question ?? '可以多說一點嗎？' })
        } else if (plan.brainstorm) {
          setPendingPlan({ summary: '', tasks: [], brainstormProposals: plan.proposals ?? [], brainstormTopic: plan.topic })
        } else {
          setPendingPlan({ summary: plan.summary ?? '', tasks: plan.tasks ?? [] })
        }
      } catch { /* ignore */ }
      return
    }

    // Checkpoint — store for banner, don't show in channel
    if (event.type === 'checkpoint') {
      try { setCheckpoint(JSON.parse(event.content)) } catch { /* ignore */ }
      return
    }

    // ── 大專案事件 ──
    if (event.type === 'roadmap') {
      try { setProject(JSON.parse(event.content) as ProjectSpec) } catch { /* ignore */ }
      return
    }
    const patchMilestone = (id: string, status: MilestoneStatus, extra?: Partial<{ blockedReason: string }>) =>
      setProject(prev => prev ? {
        ...prev,
        milestones: prev.milestones.map(m => m.id === id ? { ...m, status, ...extra } : m),
      } : prev)
    if (event.type === 'milestone_start') {
      try { const { id } = JSON.parse(event.content); patchMilestone(id, 'building') } catch { /* ignore */ }
      return
    }
    if (event.type === 'milestone_done') {
      try { const { id } = JSON.parse(event.content); patchMilestone(id, 'done') } catch { /* ignore */ }
      return
    }
    if (event.type === 'project_progress') {
      return // roadmap derives progress from milestone statuses; nothing extra to do
    }
    if (event.type === 'project_complete') {
      setProject(prev => prev ? { ...prev, status: 'completed' } : prev)
      setIsRunning(false)
      AGENT_CONFIGS.forEach(a => setAgent(a.id, 'done'))
      return
    }
    // Milestone-level blocked carries JSON {id,title,reason}; update roadmap instead of modal
    if (event.type === 'blocked' && project) {
      try {
        const { id, reason } = JSON.parse(event.content)
        if (id) {
          patchMilestone(id, 'blocked', { blockedReason: reason })
          setProject(prev => prev ? { ...prev, status: 'error' } : prev)
          setIsRunning(false)
          AGENT_CONFIGS.forEach(a => setAgent(a.id, 'idle'))
          return
        }
      } catch { /* not project blocked — fall through to default handler */ }
    }

    // Skip the completedSteps payload event (it's JSON, not display text)
    if (event.type === 'complete' && event.to === 'user' &&
        (event.content.startsWith('[') || event.content.startsWith('{'))) {
      try {
        if (event.content.startsWith('[')) {
          const steps: AgentStep[] = JSON.parse(event.content)
          setTaskState(prev => prev ? { ...prev, completedSteps: steps, status: 'completed' } : prev)
        } else {
          const { steps, projectDir } = JSON.parse(event.content) as { steps: AgentStep[], projectDir: string }
          // Has projectDir = real task execution → enter review for user confirmation
          const status = projectDir ? 'review' : 'completed'
          setTaskState(prev => prev ? { ...prev, completedSteps: steps, status, projectDir } : prev)
        }
      } catch { /* ignore */ }
      return
    }

    setEvents(prev => [...prev, event])

    const id = event.from as AgentId
    const isAgent = AGENT_CONFIGS.some(a => a.id === id)
    if (!isAgent) return

    switch (event.type) {
      case 'status':
        setAgent(id, 'thinking')
        // Track quota waiting messages for banner display
        if (event.content.includes('等待額度恢復')) {
          setQuotaStatus(event.content)
        }
        break
      case 'message':
        setAgent(id, 'talking')
        addBubble(id, event.content)
        setTimeout(() => {
          // If task is still running, show ✓ (done) instead of going back to idle
          setAgentStates(prev => prev[id] === 'talking'
            ? { ...prev, [id]: isRunningRef.current ? 'done' : 'idle' }
            : prev)
        }, 4000)
        // Incrementally track agent completion for task board progress
        setTaskState(prev => {
          if (!prev || prev.status !== 'running') return prev
          const isPlanned = prev.plannedSteps.some(s => s.agent === id)
          const alreadyDone = prev.completedSteps.some(s => s.agentId === id)
          if (!isPlanned || alreadyDone) return prev
          const step = prev.plannedSteps.find(s => s.agent === id)
          return {
            ...prev,
            completedSteps: [...prev.completedSteps, {
              agentId: id,
              task: step?.task ?? '',
              output: event.content,
              completedAt: event.timestamp,
            }],
          }
        })
        break
      case 'task_assign':
        setAgent('manager', 'talking')
        addBubble('manager', '任務分派中...')
        setTimeout(() => setAgent('manager', 'idle'), 3000)
        // Parse planned steps from content
        setTaskState(prev => {
          if (!prev) return prev
          const lines = event.content.split('\n').slice(1)
          const planned = lines.map((l, i) => {
            const match = l.match(/\d+\. (.+?): (.+)/)
            const agentName = match?.[1] ?? ''
            const task = match?.[2] ?? l
            const agentId = (AGENT_CONFIGS.find(a =>
              (prev ? agentNames[a.id] : a.defaultName) === agentName
            )?.id ?? 'coder') as AgentId
            return { agent: agentId, task, priority: i + 1 }
          })
          return { ...prev, plannedSteps: planned }
        })
        break
      case 'complete':
        setLatestSummary(event.content)
        AGENT_CONFIGS.forEach(a => setAgent(a.id, 'done'))
        setIsRunning(false)
        setCheckpoint(null)
        setTaskState(prev => {
          if (!prev) return prev
          const isPartial = event.content.startsWith('partial:')
          if (isPartial) {
            // Partial completion — don't backfill, keep "繼續跑" button visible
            return { ...prev, latestSummary: '' }
          }
          // Full completion — backfill all planned agents as done
          const completedIds = new Set(prev.completedSteps.map(s => s.agentId))
          const backfilled = prev.plannedSteps
            .filter(s => !completedIds.has(s.agent as AgentId))
            .map(s => ({
              agentId: s.agent as AgentId,
              task: s.task,
              output: '（已完成）',
              completedAt: Date.now(),
            }))
          return {
            ...prev,
            latestSummary: event.content,
            completedSteps: [...prev.completedSteps, ...backfilled],
          }
        })
        break
      case 'error':
        setAgent(id, 'idle')
        setIsRunning(false)
        setTaskState(prev => prev ? { ...prev, status: 'error' } : prev)
        break
      case 'blocked':
        setIsRunning(false)
        setBlockedReport(event.content)
        AGENT_CONFIGS.forEach(a => setAgent(a.id, 'idle'))
        break
      case 'paused':
        AGENT_CONFIGS.forEach(a => setAgent(a.id, 'resting'))
        break
      case 'resumed':
        AGENT_CONFIGS.forEach(a => setAgent(a.id, 'idle'))
        setQuotaStatus(null)
        break
    }
  }, [addBubble, setAgent, agentNames, project])

  /** Shared SSE reader — pumps /api/run stream into handleEvent */
  const pumpStream = useCallback(async (body: object, signal: AbortSignal) => {
    const res = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
    if (!res.ok || !res.body) { setIsRunning(false); return }
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split('\n\n')
      buffer = parts.pop() ?? ''
      for (const part of parts) {
        const line = part.replace(/^data: /, '').trim()
        if (!line) continue
        try { handleEvent(JSON.parse(line) as AgentEvent) } catch { /* skip malformed */ }
      }
    }
  }, [handleEvent])

  /** Approve a roadmap → run the sprint loop (big-project build) */
  const runProject = useCallback(async (approvedProject: ProjectSpec) => {
    abortRef.current?.abort()
    const abort = new AbortController()
    abortRef.current = abort
    setProject({ ...approvedProject, status: 'building' })
    setIsRunning(true)
    try {
      await pumpStream({ task: approvedProject.originalRequest, agentNames, approvedProject }, abort.signal)
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setIsRunning(false)
    } finally {
      setIsRunning(false)
    }
  }, [agentNames, pumpStream])

  const startTask = useCallback(async (
    task: string,
    approvedTasks?: SubTask[],
    files?: UploadedFile[],
    /** When continuing/resuming, pass previous state to preserve progress */
    continueFrom?: { completedSteps: AgentStep[]; plannedSteps: SubTask[]; projectDir?: string },
  ) => {
    abortRef.current?.abort()
    const abort = new AbortController()
    abortRef.current = abort

    if (!continueFrom) setEvents([])
    setPendingPlan(null)
    setIsRunning(true)
    setBlockedReport(null)
    setCheckpoint(null)
    AGENT_CONFIGS.forEach(a => setAgent(a.id, 'idle'))

    if (continueFrom) {
      // Continuation: preserve existing steps & state
      setTaskState(prev => prev ? {
        ...prev,
        status: 'running',
        completedSteps: continueFrom.completedSteps,
        plannedSteps: continueFrom.plannedSteps,
      } : prev)
    } else {
      // Fresh task: reset everything
      setLatestSummary('')
      const taskId = `task-${Date.now()}`
      setTaskState({
        taskId,
        originalTask: task,
        currentStepIndex: 0,
        plannedSteps: [],
        completedSteps: [],
        latestSummary: '',
        status: 'running',
        createdAt: Date.now(),
      })
    }

    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task, agentNames, ...(approvedTasks ? { approvedTasks } : {}), ...(files ? { files } : {}) }),
        signal: abort.signal,
      })

      if (!res.ok || !res.body) {
        setIsRunning(false)
        return
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parts = buffer.split('\n\n')
        buffer = parts.pop() ?? ''
        for (const part of parts) {
          const line = part.replace(/^data: /, '').trim()
          if (!line || line === '') continue
          try {
            const event: AgentEvent = JSON.parse(line)
            handleEvent(event)
          } catch { /* skip malformed */ }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setIsRunning(false)
        setTaskState(prev => prev ? { ...prev, status: 'error' } : prev)
      }
    } finally {
      setIsRunning(false)
    }
  }, [agentNames, handleEvent, setAgent])

  const handlePause = useCallback(() => {
    abortRef.current?.abort()
    setIsRunning(false)
    AGENT_CONFIGS.forEach(a => setAgent(a.id, 'resting'))
    setTaskState(prev => prev ? { ...prev, status: 'paused' } : prev)
  }, [setAgent])

  const handleCancel = useCallback(() => {
    abortRef.current?.abort()
    setIsRunning(false)
    AGENT_CONFIGS.forEach(a => setAgent(a.id, 'idle'))
    setTaskState(prev => prev ? { ...prev, status: 'error' } : prev)
  }, [setAgent])

  const resetTask = useCallback(() => {
    setTaskState(null)
    setPendingPlan(null)
    setIsRunning(false)
    setLatestSummary('')
    AGENT_CONFIGS.forEach(a => setAgent(a.id, 'idle'))
  }, [setAgent])

  const handleFinalize = useCallback(() => {
    setTaskState(prev => prev ? { ...prev, status: 'completed' } : prev)
    AGENT_CONFIGS.forEach(a => setAgent(a.id, 'idle'))
  }, [setAgent])

  const handleResume = useCallback(() => {
    if (!taskState) return
    const completedAgentIds = new Set(taskState.completedSteps.map(s => s.agentId))
    const remainingTasks = taskState.plannedSteps.filter(s => !completedAgentIds.has(s.agent as AgentId))

    // Nothing remaining — just mark as review
    if (remainingTasks.length === 0) {
      setTaskState(prev => prev ? { ...prev, status: 'review' } : prev)
      AGENT_CONFIGS.forEach(a => setAgent(a.id, 'idle'))
      return
    }

    const completedSummary = taskState.completedSteps
      .map(s => `${agentNames[s.agentId] ?? s.agentId}: ${s.output.slice(0, 150)}`)
      .join('\n')
    const continuationTask = `${taskState.originalTask}\n\n以下員工已完成工作（不需要重做）：\n${completedSummary}${
      taskState.projectDir ? `\n\n專案路徑（請在此目錄繼續）：${taskState.projectDir}` : ''
    }\n\n請只執行剩餘未完成的任務。`

    startTask(continuationTask, remainingTasks, undefined, {
      completedSteps: taskState.completedSteps,
      plannedSteps: taskState.plannedSteps,
      projectDir: taskState.projectDir,
    })
  }, [taskState, agentNames, startTask, setAgent])

  const handleContinueRemaining = useCallback(() => {
    if (!taskState) return
    const completedAgentIds = new Set(taskState.completedSteps.map(s => s.agentId))
    const remainingTasks = taskState.plannedSteps.filter(s => !completedAgentIds.has(s.agent as AgentId))
    if (remainingTasks.length === 0) return

    const completedSummary = taskState.completedSteps
      .map(s => `${agentNames[s.agentId] ?? s.agentId}: ${s.output.slice(0, 150)}`)
      .join('\n')
    const continuationTask = `${taskState.originalTask}\n\n以下員工已完成工作（不需要重做）：\n${completedSummary}${
      taskState.projectDir ? `\n\n專案路徑（請在此目錄繼續）：${taskState.projectDir}` : ''
    }\n\n請只執行剩餘未完成的任務。`

    startTask(continuationTask, remainingTasks, undefined, {
      completedSteps: taskState.completedSteps,
      plannedSteps: taskState.plannedSteps,
      projectDir: taskState.projectDir,
    })
  }, [taskState, agentNames, startTask])

  const handleRevise = useCallback((feedback: string) => {
    if (!taskState) return
    const completedSummary = taskState.completedSteps
      .map(s => `${agentNames[s.agentId] ?? s.agentId}: ${s.output.slice(0, 200)}`)
      .join('\n')
    const projectDir = taskState.projectDir

    // Build revision task that carries full context of previous work
    const reviseTask = `${taskState.originalTask}\n\n以下是上一輪已完成的工作成果（在這基礎上修改，不要重做）：\n${completedSummary}${
      projectDir ? `\n\n專案路徑（請在此目錄修改，不要建新目錄）：${projectDir}` : ''
    }\n\n老闆驗收後的修改要求：${feedback}`

    // Use startTask but preserve projectDir in the new taskState
    abortRef.current?.abort()
    const abort = new AbortController()
    abortRef.current = abort

    // Keep previous events visible, just add to them
    setPendingPlan(null)
    setIsRunning(true)
    setCheckpoint(null)
    setBlockedReport(null)
    AGENT_CONFIGS.forEach(a => setAgent(a.id, 'idle'))

    // Preserve completedSteps from previous round
    const prevSteps = taskState.completedSteps
    setTaskState(prev => prev ? {
      ...prev,
      status: 'running',
      completedSteps: prevSteps,
    } : prev)

    // Send request
    ;(async () => {
      try {
        const res = await fetch('/api/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ task: reviseTask, agentNames, approvedTasks: taskState.plannedSteps }),
          signal: abort.signal,
        })

        if (!res.ok || !res.body) { setIsRunning(false); return }

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buf = ''
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          const parts = buf.split('\n\n')
          buf = parts.pop() ?? ''
          for (const part of parts) {
            const line = part.replace(/^data: /, '').trim()
            if (!line) continue
            try { handleEvent(JSON.parse(line) as AgentEvent) } catch { /* skip */ }
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setIsRunning(false)
          setTaskState(prev => prev ? { ...prev, status: 'error' } : prev)
        }
      } finally {
        setIsRunning(false)
      }
    })()
  }, [taskState, agentNames, handleEvent, setAgent])

  const handleIntervene = useCallback(() => {
    if (!interventionInput.trim() || !taskState) return
    const completedSummary = taskState.completedSteps
      .map(s => `${agentNames[s.agentId] ?? s.agentId}: ${s.output.slice(0, 100)}`)
      .join('; ')
    const newTask = `${taskState.originalTask}\n\n老闆中途指引：${interventionInput.trim()}${
      completedSummary ? `\n\n已完成：${completedSummary}` : ''
    }${taskState.projectDir ? `\n\n專案路徑（請在此目錄繼續）：${taskState.projectDir}` : ''}`
    setShowIntervention(false)
    setInterventionInput('')
    setCheckpoint(null)
    startTask(newTask, taskState.plannedSteps, undefined, {
      completedSteps: taskState.completedSteps,
      plannedSteps: taskState.plannedSteps,
      projectDir: taskState.projectDir,
    })
  }, [taskState, interventionInput, agentNames, startTask])

  const continueAfterBlocked = useCallback(() => {
    if (!taskState || !blockedInput.trim()) return
    const completedSummary = taskState.completedSteps
      .map(s => `${agentNames[s.agentId] ?? s.agentId}: ${s.output.slice(0, 100)}`)
      .join('; ')
    const newTask = `${taskState.originalTask}\n\n主管補充指引：${blockedInput.trim()}${
      completedSummary ? `\n\n已完成：${completedSummary}` : ''
    }${taskState.projectDir ? `\n\n專案路徑（請在此目錄繼續）：${taskState.projectDir}` : ''}`
    setBlockedReport(null)
    setBlockedInput('')
    startTask(newTask, taskState.plannedSteps, undefined, {
      completedSteps: taskState.completedSteps,
      plannedSteps: taskState.plannedSteps,
      projectDir: taskState.projectDir,
    })
  }, [taskState, blockedInput, agentNames, startTask])

  const handleDmClose = useCallback(() => {
    if (planDiscussionContext !== null && dmAgent === 'manager' && taskState) {
      const history = dmHistories['manager'] ?? []
      if (history.length > 0) {
        const discussion = history
          .filter(m => !m.streaming)
          .map(m => `[${m.from === 'user' ? '你' : agentNames.manager}] ${m.content}`)
          .join('\n')
        const newTask = `${taskState.originalTask}\n\n與 Alex 的討論記錄：\n${discussion}\n\n請根據以上討論重新規劃任務`
        setPostDiscussionTask(newTask)
      }
    }
    setDmAgent(null)
    setPlanDiscussionContext(null)
  }, [planDiscussionContext, dmAgent, dmHistories, taskState, agentNames])

  const handleDiscussPlan = useCallback(() => {
    if (!pendingPlan) return
    const taskList = pendingPlan.tasks
      .map((t, i) => `${i + 1}. [${agentNames[t.agent as AgentId] ?? t.agent}] ${t.task}`)
      .join('\n')
    const context = `你（Alex）剛提出了以下計劃，老闆想和你討論細節：\n\n摘要：${pendingPlan.summary}\n\n計劃任務：\n${taskList}\n\n請根據老闆的意見討論或調整計劃。若老闆同意，他會點「確認，開始工作」；若需要修改，請說明你的新想法。`
    setPlanDiscussionContext(context)
    setDmAgent('manager')
  }, [pendingPlan, agentNames])

  const handleNameChange = useCallback((agentId: AgentId, name: string) => {
    const updated = { ...agentNames, [agentId]: name }
    setAgentNames(updated)
    saveAgentNames(updated)
  }, [agentNames])

  useEffect(() => () => abortRef.current?.abort(), [])

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (dragRef.current) {
        const delta = dragRef.current.startX - e.clientX
        setTaskPanelWidth(Math.min(700, Math.max(240, dragRef.current.startWidth + delta)))
      }
      if (vDragRef.current) {
        const delta = e.clientY - vDragRef.current.startY
        setBottomHeight(Math.min(700, Math.max(150, vDragRef.current.startHeight - delta)))
      }
    }
    const onUp = () => {
      dragRef.current = null
      vDragRef.current = null
      document.body.style.cursor = ''
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
    }
  }, [])

  return (
    <div className="bg-gray-950 flex flex-col min-h-screen md:h-screen md:overflow-hidden">
      <header className="shrink-0 px-4 py-2 flex items-center gap-3" style={{
        background: 'linear-gradient(90deg, rgba(13,10,35,0.95) 0%, rgba(9,8,28,0.95) 50%, rgba(13,10,35,0.95) 100%)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid rgba(139,92,246,0.15)',
        boxShadow: '0 1px 0 rgba(139,92,246,0.08)',
      }}>
        <div className="flex items-center gap-2">
          <span className="text-lg">🏢</span>
          <h1 className="font-bold text-sm tracking-tight" style={{
            background: 'linear-gradient(135deg, #fff 0%, #c4b5fd 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
          }}>AI Office</h1>
          <span className="hidden sm:inline text-xs font-medium px-2 py-0.5 rounded-full" style={{
            background: 'rgba(139,92,246,0.15)',
            color: 'rgba(196,181,253,0.8)',
            border: '1px solid rgba(139,92,246,0.2)',
          }}>虛擬 AI 辦公室</span>
        </div>
        <div className="ml-auto flex items-center gap-2 text-xs">
          {isRunning && (
            <span className="flex items-center gap-1.5 px-2 py-1 rounded-full" style={{
              background: 'rgba(6,182,212,0.1)',
              border: '1px solid rgba(6,182,212,0.25)',
              color: '#67e8f9',
            }}>
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
              運行中
            </span>
          )}
          <button
            onClick={() => setShowFileManager(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-all"
            style={{
              color: 'rgba(209,213,219,0.8)',
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.04)',
            }}
            onMouseEnter={e => {
              const el = e.currentTarget
              el.style.background = 'rgba(255,255,255,0.08)'
              el.style.color = '#fff'
            }}
            onMouseLeave={e => {
              const el = e.currentTarget
              el.style.background = 'rgba(255,255,255,0.04)'
              el.style.color = 'rgba(209,213,219,0.8)'
            }}
          >
            <span>📁</span> Files
          </button>
          <span className="hidden sm:inline text-gray-600 text-xs">點擊 Agent 可私訊</span>
        </div>
      </header>

      <div className="flex-1 px-3 pt-2 md:px-4 md:pt-3 min-h-0 overflow-hidden">
        {/* Outer relative div for PersonalAssistantAvatar (fixed px offset from corner) */}
        <div className="relative w-full h-full">
          <OfficeCanvas
            agentStates={agentStates}
            speechBubbles={speechBubbles}
            agentNames={agentNames}
            onAgentClick={setDmAgent}
            onPaClick={() => setPaOpen(v => !v)}
          />
          {/* Aspect-ratio wrapper aligned to canvas — lets overlays use % coords */}
          <div className="absolute top-0 left-0 w-full pointer-events-none" style={{ aspectRatio: '1200/500' }}>
            <WallMonitor />
            <AgentLabels agentStates={agentStates} agentNames={agentNames} />
          </div>
        </div>
      </div>

      {/* Vertical drag handle — desktop only */}
      <div
        className="hidden md:flex items-center justify-center h-3 cursor-row-resize shrink-0 mx-3 group"
        onMouseDown={(e) => {
          vDragRef.current = { startY: e.clientY, startHeight: bottomHeight }
          document.body.style.cursor = 'row-resize'
          e.preventDefault()
        }}
      >
        <div className="h-0.5 w-16 bg-gray-700 rounded-full group-hover:bg-gray-500 group-active:bg-blue-500 transition-colors" />
      </div>

      {/* Wave Checkpoint Banner */}
      {checkpoint && isRunning && (
        <div className="mx-3 md:mx-4 mb-1 flex items-center gap-2 px-3 py-2 rounded-lg text-xs shrink-0" style={{
          background: 'rgba(49,46,129,0.3)',
          border: '1px solid rgba(99,102,241,0.3)',
          backdropFilter: 'blur(8px)',
        }}>
          <span className="text-indigo-400 font-medium shrink-0">Wave {checkpoint.wave} ✓</span>
          <span className="text-gray-400 flex-1 truncate">{checkpoint.summary}</span>
          <button
            onClick={() => { handlePause(); setShowIntervention(true) }}
            className="text-orange-400 hover:text-orange-300 shrink-0 font-medium transition-colors"
          >
            干預
          </button>
          <button
            onClick={() => setCheckpoint(null)}
            className="text-gray-600 hover:text-gray-400 transition-colors"
          >
            ✕
          </button>
        </div>
      )}

      {/* Quota Waiting Banner */}
      {quotaStatus && (
        <div className="mx-3 md:mx-4 mb-1 flex items-center gap-2 px-3 py-2 rounded-lg text-xs shrink-0" style={{
          background: 'rgba(120,80,20,0.3)',
          border: '1px solid rgba(200,150,50,0.3)',
          backdropFilter: 'blur(8px)',
        }}>
          <span className="text-amber-400 font-medium shrink-0 animate-pulse">⏸</span>
          <span className="text-amber-300 flex-1 truncate">{quotaStatus}</span>
        </div>
      )}

      {/* Desktop: side-by-side | Mobile: channel full width */}
      <div
        className="flex px-3 pb-3 md:px-4 md:pb-4 gap-0 shrink-0"
        style={{ height: bottomHeight }}
      >
        {/* Public channel — full width on mobile, flex-1 on desktop */}
        <div className="flex-1 rounded-xl overflow-hidden min-h-0" style={{
          background: 'rgba(9,14,28,0.9)',
          border: '1px solid rgba(255,255,255,0.07)',
          boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
        }}>
          <PublicChannel
            events={events}
            agentNames={agentNames}
            onClear={clearChannel}
            clearing={clearing}
          />
        </div>

        {/* Drag handle — desktop only */}
        <div
          className="hidden md:flex items-center justify-center w-3 cursor-col-resize shrink-0 group"
          onMouseDown={(e) => {
            dragRef.current = { startX: e.clientX, startWidth: taskPanelWidth }
            document.body.style.cursor = 'col-resize'
            e.preventDefault()
          }}
        >
          <div className="w-0.5 h-12 bg-gray-700 rounded-full group-hover:bg-gray-500 group-active:bg-blue-500 transition-colors" />
        </div>

        {/* Desktop: always visible side panel */}
        <div
          className="hidden md:flex flex-col rounded-xl overflow-hidden shrink-0"
          style={{
            width: taskPanelWidth,
            background: 'rgba(9,14,28,0.9)',
            border: '1px solid rgba(139,92,246,0.15)',
            boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
          }}
        >
          <TaskPanel
            onSubmit={(task, files) => startTask(task, undefined, files)}
            onConfirmPlan={(tasks) => taskState && startTask(taskState.originalTask, tasks)}
            onClearPlan={() => setPendingPlan(null)}
            onAnswerConfirm={(answer) => taskState && startTask(`${taskState.originalTask}\n\n用戶補充：${answer}`)}
            onReset={resetTask}
            onCancel={handleCancel}
            onPause={handlePause}
            onResume={handleResume}
            onDiscussPlan={handleDiscussPlan}
            onReplan={(task) => { startTask(task); setPostDiscussionTask(null) }}
            onFinalize={handleFinalize}
            onRevise={handleRevise}
            onContinueRemaining={handleContinueRemaining}
            pendingPlan={pendingPlan}
            postDiscussionTask={postDiscussionTask}
            taskState={taskState}
            isRunning={isRunning}
            agentNames={agentNames}
          />
        </div>
      </div>

      {/* Mobile: floating tab button (right edge) */}
      <button
        className="md:hidden fixed right-0 top-1/2 -translate-y-1/2 z-40 bg-gray-800 border border-gray-700 border-r-0 rounded-l-xl py-5 px-1.5 flex flex-col items-center gap-1 shadow-lg"
        onClick={() => setShowTaskPanel(true)}
        aria-label="開啟任務看板"
      >
        <span className="text-base">📋</span>
        {isRunning && <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />}
        {taskState && !isRunning && taskState.status === 'review' && (
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
        )}
        {taskState && !isRunning && taskState.status === 'completed' && (
          <span className="w-2 h-2 rounded-full bg-green-400" />
        )}
      </button>

      {/* Mobile: task panel overlay */}
      {showTaskPanel && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          onClick={() => setShowTaskPanel(false)}
        />
      )}
      <div className={`md:hidden fixed inset-y-0 right-0 z-50 w-[85vw] max-w-sm bg-gray-900 border-l border-gray-700 shadow-2xl flex flex-col transition-transform duration-300 ease-out ${showTaskPanel ? 'translate-x-0' : 'translate-x-full'}`}>
        {/* Panel header with close */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-gray-700 shrink-0">
          <span className="text-white font-semibold text-sm">📋 任務看板</span>
          <button
            onClick={() => setShowTaskPanel(false)}
            className="text-gray-500 hover:text-white text-lg leading-none px-1"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-hidden">
          <TaskPanel
            onSubmit={(task, files) => { startTask(task, undefined, files); setShowTaskPanel(false) }}
            onConfirmPlan={(tasks) => { taskState && startTask(taskState.originalTask, tasks); setShowTaskPanel(false) }}
            onClearPlan={() => setPendingPlan(null)}
            onAnswerConfirm={(answer) => {
              taskState && startTask(`${taskState.originalTask}\n\n用戶補充：${answer}`)
              setShowTaskPanel(false)
            }}
            onReset={resetTask}
            onCancel={handleCancel}
            onPause={handlePause}
            onResume={handleResume}
            onDiscussPlan={() => { handleDiscussPlan(); setShowTaskPanel(false) }}
            onReplan={(task) => { startTask(task); setPostDiscussionTask(null); setShowTaskPanel(false) }}
            onFinalize={handleFinalize}
            onRevise={handleRevise}
            onContinueRemaining={handleContinueRemaining}
            pendingPlan={pendingPlan}
            postDiscussionTask={postDiscussionTask}
            taskState={taskState}
            isRunning={isRunning}
            agentNames={agentNames}
            hideHeader
          />
        </div>
      </div>

      {/* 大專案藍圖：審核 + 即時施工進度 */}
      {project && (
        <div className="fixed left-3 top-20 z-40 w-[90vw] max-w-sm md:w-96">
          <Roadmap
            project={project}
            isRunning={isRunning}
            onApprove={() => runProject(project)}
            onDismiss={() => setProject(null)}
          />
        </div>
      )}

      {dmAgent && (
        <DMPanel
          agentId={dmAgent}
          agentName={agentNames[dmAgent]}
          taskId={currentTaskId}
          latestSummary={planDiscussionContext ?? latestSummary}
          projectDir={taskState?.projectDir}
          agentNames={agentNames}
          messages={dmHistories[dmAgent] ?? []}
          onMessagesChange={(updater) => setDmHistories(prev => {
            const current = prev[dmAgent!] ?? []
            const newMsgs = typeof updater === 'function' ? updater(current) : updater
            return { ...prev, [dmAgent!]: newMsgs }
          })}
          onClose={handleDmClose}
          onNameChange={handleNameChange}
        />
      )}

      {/* Blocked / Boss Intervention Alert */}
      {blockedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{
          background: 'rgba(0,0,0,0.75)',
          backdropFilter: 'blur(8px)',
        }}>
          <div className="w-full max-w-lg rounded-2xl overflow-hidden" style={{
            background: 'linear-gradient(135deg, rgba(13,10,28,0.98) 0%, rgba(10,8,22,0.98) 100%)',
            border: '1px solid rgba(239,68,68,0.35)',
            boxShadow: '0 20px 60px rgba(0,0,0,0.6), 0 0 0 1px rgba(239,68,68,0.1)',
            animation: 'slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
          }}>
            <div className="flex items-center gap-2 px-4 py-3 border-b" style={{
              background: 'rgba(127,29,29,0.3)',
              borderColor: 'rgba(239,68,68,0.25)',
            }}>
              <span className="text-xl">🚫</span>
              <span className="text-red-300 font-semibold">需要你介入</span>
              <span className="text-xs text-red-500 ml-1">修正循環已達上限</span>
            </div>
            <div className="p-4 max-h-60 overflow-y-auto">
              <pre className="text-sm text-gray-300 whitespace-pre-wrap font-sans leading-relaxed">{blockedReport}</pre>
            </div>
            <div className="px-4 pb-2">
              <div className="text-xs text-gray-500 mb-1.5">提供指引讓任務繼續：</div>
              <textarea
                className="w-full text-white text-sm px-3 py-2 rounded-lg outline-none resize-none placeholder-gray-600 transition-all"
                style={{
                  background: 'rgba(13,17,30,0.8)',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
                onFocus={e => { e.target.style.borderColor = 'rgba(251,146,60,0.5)' }}
                onBlur={e => { e.target.style.borderColor = 'rgba(255,255,255,0.08)' }}
                placeholder="說明如何解決問題，或調整方向..."
                rows={3}
                value={blockedInput}
                onChange={e => setBlockedInput(e.target.value)}
              />
            </div>
            <div className="flex gap-2 p-4 pt-2 border-t" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
              <button
                onClick={continueAfterBlocked}
                disabled={!blockedInput.trim()}
                className="flex-1 text-white py-2 rounded-lg text-sm transition-all disabled:opacity-40"
                style={{ background: 'linear-gradient(135deg, #c2410c 0%, #9a3412 100%)' }}
              >
                ▶ 繼續執行
              </button>
              <button
                onClick={() => { setBlockedReport(null); setBlockedInput('') }}
                className="flex-1 text-gray-300 py-2 rounded-lg text-sm transition-colors"
                style={{ background: 'rgba(55,65,81,0.7)' }}
              >
                知道了，我來想想
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Voluntary Intervention Modal */}
      {showIntervention && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-gray-900 border border-indigo-700/60 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 bg-indigo-900/30 border-b border-indigo-800/40">
              <span className="text-xl">✋</span>
              <span className="text-indigo-300 font-semibold">中途干預</span>
              {checkpoint && <span className="text-xs text-indigo-500 ml-1">Wave {checkpoint.wave} 完成後</span>}
            </div>
            {checkpoint && (
              <div className="px-4 py-3 text-sm text-gray-400 border-b border-gray-800">
                <span className="text-gray-500">已完成：</span>{checkpoint.summary}
              </div>
            )}
            <div className="p-4">
              <div className="text-xs text-gray-400 mb-1.5">說明你要調整的方向：</div>
              <textarea
                className="w-full bg-gray-800 text-white text-sm px-3 py-2 rounded-lg border border-gray-700 focus:border-indigo-500 outline-none resize-none placeholder-gray-600"
                placeholder="例：UI 改成深色主題，後端改用 PostgreSQL..."
                rows={3}
                value={interventionInput}
                onChange={e => setInterventionInput(e.target.value)}
                autoFocus
              />
            </div>
            <div className="flex gap-2 p-4 pt-0">
              <button
                onClick={handleIntervene}
                disabled={!interventionInput.trim()}
                className="flex-1 bg-indigo-700 hover:bg-indigo-600 disabled:opacity-40 text-white py-2 rounded-lg text-sm transition-colors"
              >
                ▶ 重新執行（含新指引）
              </button>
              <button
                onClick={() => { setShowIntervention(false); setInterventionInput('') }}
                className="flex-1 bg-gray-700 hover:bg-gray-600 text-gray-300 py-2 rounded-lg text-sm transition-colors"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Personal Assistant panel — opened via canvas avatar */}
      <PersonalAssistant open={paOpen} onToggle={() => setPaOpen(v => !v)} />

      {/* File Manager drawer */}
      {showFileManager && (
        <FileManager onClose={() => setShowFileManager(false)} />
      )}
    </div>
  )
}
