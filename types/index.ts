export type AgentId = 'manager' | 'coder' | 'qa' | 'designer' | 'scribe' | 'uxTester' | 'researcher' | 'devops' | 'writer'
export type UserOrAgent = AgentId | 'user'
export type AgentState = 'idle' | 'thinking' | 'typing' | 'talking' | 'resting' | 'done'

export interface AgentEvent {
  type: 'message' | 'status' | 'task_assign' | 'complete' | 'error' | 'paused' | 'resumed' | 'dm_reply' | 'plan' | 'blocked' | 'token_usage' | 'checkpoint'
    | 'roadmap' | 'milestone_start' | 'milestone_done' | 'project_progress' | 'project_complete'
  from: UserOrAgent
  to: UserOrAgent | 'all'
  content: string
  taskId?: string
  timestamp: number
}

export interface TokenRecord {
  timestamp: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  costUsd: number
}

// Personal assistant types
export interface PersonalMessage {
  role: 'user' | 'assistant'
  content: string
  timestamp: number
}

export interface PersonalCategory {
  name: string
  file: string
  emoji: string
}

export interface SubTask {
  agent: AgentId
  task: string
  priority: number
}

export interface AgentStep {
  agentId: AgentId
  task: string
  output: string
  completedAt: number
}

export interface TaskState {
  taskId: string
  originalTask: string
  currentStepIndex: number
  plannedSteps: SubTask[]
  completedSteps: AgentStep[]
  latestSummary: string
  projectDir?: string
  pausedAt?: number
  resumeAt?: number
  status: 'running' | 'paused' | 'review' | 'completed' | 'error'
  createdAt: number
}

export interface DMMessage {
  agentId: AgentId
  taskId: string
  message: string
}

export interface DmChatMessage {
  from: 'user' | AgentId
  content: string
  timestamp: number
  streaming?: boolean
}

export interface UploadedFile {
  name: string
  path: string   // 伺服器端絕對路徑
  size: number
  type: string   // MIME type
}

export interface BrainstormProposal {
  title: string
  pitch: string
  description: string
  highlight: string
  agents: string[]
  complexity: 'simple' | 'medium' | 'complex'
}

export interface AgentConfig {
  id: AgentId
  defaultName: string
  role: string
  color: string
  accentColor: string
}

// ── 大專案：里程碑 + 專案規格 ──

export type MilestoneStatus = 'pending' | 'building' | 'verifying' | 'done' | 'blocked'

/** 里程碑開工前需不需要外部資源 provisioning（由 Hermes 瀏覽器自動化處理） */
export type ProvisionKind = 'none' | 'supabase'

export interface Milestone {
  id: string
  title: string
  description: string            // 這個里程碑交付什麼
  acceptanceCriteria: string[]   // 驗收標準
  dependsOn: string[]            // 依賴的里程碑 id
  status: MilestoneStatus
  provision?: ProvisionKind      // 預設 none；'supabase' 時 sprint 迴圈先委派 Hermes 建 DB
  subTasks?: SubTask[]           // 執行時才拆解出來
  completedSteps?: AgentStep[]
  blockedReason?: string
}

export type ProjectStatus = 'planning' | 'building' | 'paused' | 'completed' | 'error'

export interface ProjectSpec {
  id: string
  originalRequest: string
  productName: string
  prd: string                    // markdown PRD
  architecture: string           // markdown：技術棧、檔案結構、資料模型
  techStack: string[]
  projectDir: string
  milestones: Milestone[]
  status: ProjectStatus
  createdAt: number
  updatedAt: number
}

/** architect 階段回傳的原始 JSON 結構（落盤前由 route 補上 id/projectDir/status 等欄位） */
export interface ArchitectOutput {
  productName: string
  prd: string
  architecture: string
  techStack: string[]
  milestones: Array<{
    title: string
    description: string
    acceptanceCriteria: string[]
    dependsOn?: string[]
    provision?: ProvisionKind
  }>
}
