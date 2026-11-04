/** Typed client for the Office Engine (proxied via /engine rewrite). */

export interface ProjectView {
  id: string
  name: string
  goal: string
  pipeline: string
  priority: number
  trust_level: 'L0' | 'L1' | 'L2'
  status: string
  prd: string | null
  total_milestones: number
  done_milestones: number
  active_milestone: string | null
  total_cost_usd: number
}

export interface EmployeeView {
  role: string
  displayName: string
  persona: string
  model: string
  state: 'working' | 'idle'
  currentTask: string | null
}

export interface Overview {
  ok: boolean
  tasksByStatus: Record<string, number>
  projects: ProjectView[]
  employees: EmployeeView[]
  todayCostUsd: number
  todayDoneTasks: number
  pendingDecisions: number
  latestEventId: number
}

export interface OfficeEvent {
  id: number
  ts: string
  type: string
  task_id: string | null
  project_id: string | null
  agent_role: string | null
  payload_json: string
}

export interface DecisionView {
  id: string
  ts: string
  kind: string
  title: string
  body: string
  project_id: string | null
}

export interface DmMessage {
  id: string
  ts: string
  from_role: string
  to_role: string | null
  content: string
}

export interface TaskRow {
  id: string
  project_id: string | null
  project_name: string | null
  milestone_id: string | null
  title: string
  assignee_role: string | null
  priority: number
  status: string
  retry_count: number
  qa_rejections: number
  cost_usd: number
  duration_sec: number
  created_at: string
  updated_at: string
  wake_condition?: string | null
  blocked_reason?: string | null
}

/** True when a work item is paused waiting for the boss to reply on its card. */
export function isWaitingOnBoss(t: { status: string; wake_condition?: string | null }): boolean {
  return t.status === 'blocked' && t.wake_condition === 'boss_reply'
}

export interface ThreadItem {
  ts: string
  author: string
  kind: 'comment' | 'ask' | 'said' | 'qa' | 'status' | 'delivery' | 'error'
  text: string
}

export interface TaskThreadView {
  ok: boolean
  task: TaskRow & {
    description?: string
    acceptance?: string
    blocked_reason?: string | null
    result_summary?: string | null
  }
  thread: ThreadItem[]
}

export interface DayStat {
  day: string
  costUsd: number
  doneTasks: number
}

export interface Stats {
  ok: boolean
  days: DayStat[]
  totalCostUsd: number
  totalDoneTasks: number
  activeMemories: number
}

export interface MemoryRow {
  id: string
  owner: string
  tier: string
  content: string
  confidence: number
  created_at: string
  last_used_at: string | null
}

export interface EngineHealth {
  ok: boolean
  version: string
  uptimeSec: number
  tasksByStatus: Record<string, number>
}

export interface MilestoneRow {
  id: string
  title: string
  status: string
  position: number
}

export interface ProjectTaskRow {
  id: string
  title: string
  status: string
  assignee_role: string | null
  milestone_id: string | null
}

export interface ProjectDetailView {
  project: ProjectView
  milestones: MilestoneRow[]
  tasks: ProjectTaskRow[]
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/engine${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Engine ${path} → ${res.status}: ${body.slice(0, 200)}`)
  }
  return (await res.json()) as T
}

export const engineApi = {
  overview: () => request<Overview>('/overview'),
  stats: () => request<Stats>('/stats'),
  health: () => request<EngineHealth>('/health'),
  tasks: () => request<{ tasks: TaskRow[] }>('/tasks'),
  memories: () => request<{ memories: MemoryRow[] }>('/memories'),
  events: (after: number) => request<{ events: OfficeEvent[] }>(`/events?after=${after}&limit=100`),
  decisions: () => request<{ decisions: DecisionView[] }>('/decisions'),
  resolveDecision: (id: string, approve: boolean, note?: string) =>
    request(`/decisions/${id}`, { method: 'POST', body: JSON.stringify({ approve, note }) }),
  answerProjectQuestions: (projectId: string, answers: string[]) =>
    request(`/projects/${encodeURIComponent(projectId)}/answer`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
  createProject: (input: { name: string; goal: string; trustLevel: string; priority: number }) =>
    request<{ ok: boolean; project: { id: string } }>('/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  controlProject: (id: string, action: 'pause' | 'resume' | 'cancel') =>
    request(`/projects/${id}/control`, { method: 'POST', body: JSON.stringify({ action }) }),
  projectDetail: (id: string) => request<ProjectDetailView>(`/projects/${id}`),
  dm: (role: string) => request<{ messages: DmMessage[] }>(`/dm?role=${encodeURIComponent(role)}`),
  sendDm: (toRole: string, content: string) =>
    request('/dm', { method: 'POST', body: JSON.stringify({ toRole, content }) }),
  renameAgent: (role: string, displayName: string) =>
    request(`/agents/${encodeURIComponent(role)}/rename`, {
      method: 'POST',
      body: JSON.stringify({ displayName }),
    }),
  taskThread: (id: string) => request<TaskThreadView>(`/tasks/${encodeURIComponent(id)}/thread`),
  commentOnTask: (id: string, content: string) =>
    request(`/tasks/${encodeURIComponent(id)}/comment`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  setTaskStatus: (id: string, to: string) =>
    request(`/tasks/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ to }),
    }),
}
