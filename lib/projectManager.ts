import { ProjectSpec, Milestone, MilestoneStatus, ArchitectOutput } from '@/types'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'
import { v4 as uuidv4 } from 'uuid'

// 專案大腦落盤在專案目錄內，隨專案走、被 git checkpoint 一起記錄
const PROJECT_FILE = '.ai-office-project.json'
const PROJECTS_ROOT = path.join(os.homedir(), '.ai-office-workspace', 'projects')

function projectFilePath(projectDir: string): string {
  return path.join(projectDir, PROJECT_FILE)
}

/**
 * 把 architect 階段的原始 JSON 輸出組裝成完整 ProjectSpec。
 * 為每個里程碑配 uuid，並把 architect 用 title 表示的 dependsOn 轉成里程碑 id。
 * 找不到對應 title 的依賴會被忽略（容錯）。
 */
export function buildProjectFromArchitect(
  out: ArchitectOutput,
  originalRequest: string,
  projectDir: string,
): ProjectSpec {
  const now = Date.now()
  // 先配 id，建立 title → id 對照表
  const withIds = out.milestones.map(m => ({ ...m, id: uuidv4() }))
  const titleToId = new Map(withIds.map(m => [m.title.trim(), m.id]))

  const milestones: Milestone[] = withIds.map(m => ({
    id: m.id,
    title: m.title,
    description: m.description,
    acceptanceCriteria: m.acceptanceCriteria ?? [],
    dependsOn: (m.dependsOn ?? [])
      .map(dep => titleToId.get(dep.trim()))
      .filter((id): id is string => Boolean(id)),
    provision: m.provision ?? 'none',
    status: 'pending' as MilestoneStatus,
  }))

  return {
    id: uuidv4(),
    originalRequest,
    productName: out.productName,
    prd: out.prd,
    architecture: out.architecture,
    techStack: out.techStack ?? [],
    projectDir,
    milestones,
    status: 'planning',
    createdAt: now,
    updatedAt: now,
  }
}

/** 解析 architect 回傳的 JSON 字串，失敗回 null */
export function parseArchitectOutput(raw: string): ArchitectOutput | null {
  try {
    const cleaned = raw.replace(/```(?:json)?\s*/g, '').replace(/```/g, '')
    const match = cleaned.match(/\{[\s\S]*\}/)
    if (!match) return null
    const parsed = JSON.parse(match[0]) as Partial<ArchitectOutput>
    if (!parsed.productName || !Array.isArray(parsed.milestones) || parsed.milestones.length === 0) {
      return null
    }
    return {
      productName: parsed.productName,
      prd: parsed.prd ?? '',
      architecture: parsed.architecture ?? '',
      techStack: parsed.techStack ?? [],
      milestones: parsed.milestones,
    }
  } catch {
    return null
  }
}

/** 寫入專案規格（永遠寫入新的 updatedAt，不 mutate 傳入物件） */
export async function saveProject(project: ProjectSpec): Promise<ProjectSpec> {
  const next: ProjectSpec = { ...project, updatedAt: Date.now() }
  await fs.mkdir(project.projectDir, { recursive: true })
  await fs.writeFile(projectFilePath(project.projectDir), JSON.stringify(next, null, 2), 'utf-8')
  return next
}

/** 從專案目錄讀取專案規格，找不到回 null */
export async function loadProjectFromDir(projectDir: string): Promise<ProjectSpec | null> {
  try {
    const data = await fs.readFile(projectFilePath(projectDir), 'utf-8')
    return JSON.parse(data) as ProjectSpec
  } catch {
    return null
  }
}

/** 以 projectId 在 projects 根目錄下尋找對應專案 */
export async function loadProject(projectId: string): Promise<ProjectSpec | null> {
  const all = await listProjects()
  return all.find(p => p.id === projectId) ?? null
}

/** 掃描 projects 根目錄，回傳所有有專案大腦的專案（最新更新排前面） */
export async function listProjects(): Promise<ProjectSpec[]> {
  let dirs: string[]
  try {
    dirs = await fs.readdir(PROJECTS_ROOT)
  } catch {
    return []
  }

  const projects: ProjectSpec[] = []
  for (const dir of dirs) {
    const project = await loadProjectFromDir(path.join(PROJECTS_ROOT, dir))
    if (project) projects.push(project)
  }
  return projects.sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 不可變地更新某個里程碑的狀態與欄位，回傳新的 ProjectSpec（未落盤） */
export function updateMilestone(
  project: ProjectSpec,
  milestoneId: string,
  patch: Partial<Milestone>,
): ProjectSpec {
  return {
    ...project,
    milestones: project.milestones.map(m =>
      m.id === milestoneId ? { ...m, ...patch } : m
    ),
  }
}

/**
 * 取得下一個可執行的里程碑：狀態為 pending 且所有依賴都已 done。
 * 沒有可執行的（全部完成、或被依賴卡住）回 null。
 */
export function nextRunnableMilestone(project: ProjectSpec): Milestone | null {
  const doneIds = new Set(
    project.milestones.filter(m => m.status === 'done').map(m => m.id)
  )
  return (
    project.milestones.find(
      m => m.status === 'pending' && m.dependsOn.every(dep => doneIds.has(dep))
    ) ?? null
  )
}

/** 進度摘要：完成數 / 總數 */
export function projectProgress(project: ProjectSpec): { done: number; total: number } {
  const total = project.milestones.length
  const done = project.milestones.filter(m => m.status === 'done').length
  return { done, total }
}

/** 是否所有里程碑都已 done */
export function isProjectComplete(project: ProjectSpec): boolean {
  return project.milestones.length > 0 && project.milestones.every(m => m.status === 'done')
}

/** 統計各狀態里程碑數量（前端進度條/除錯用） */
export function countByStatus(project: ProjectSpec): Record<MilestoneStatus, number> {
  const counts: Record<MilestoneStatus, number> = {
    pending: 0, building: 0, verifying: 0, done: 0, blocked: 0,
  }
  for (const m of project.milestones) counts[m.status]++
  return counts
}
