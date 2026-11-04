/** Status → label/color metadata shared by table, board and detail views. */

export interface StatusMeta {
  label: string
  /** dot color */
  dot: string
  /** text color */
  text: string
}

export const TASK_STATUS: Record<string, StatusMeta> = {
  draft: { label: '草稿', dot: 'bg-zinc-500', text: 'text-zinc-400' },
  planned: { label: '已排程', dot: 'bg-zinc-400', text: 'text-zinc-300' },
  queued: { label: '排隊中', dot: 'bg-sky-400', text: 'text-sky-300' },
  running: { label: '進行中', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  review: { label: '驗收中', dot: 'bg-violet-400', text: 'text-violet-300' },
  rejected: { label: '被退件', dot: 'bg-amber-400', text: 'text-amber-300' },
  failed: { label: '失敗', dot: 'bg-red-400', text: 'text-red-300' },
  done: { label: '完成', dot: 'bg-emerald-500', text: 'text-emerald-400' },
  dead_letter: { label: '卡死', dot: 'bg-red-500', text: 'text-red-400' },
  blocked: { label: '暫停', dot: 'bg-zinc-500', text: 'text-zinc-400' },
  cancelled: { label: '已取消', dot: 'bg-zinc-600', text: 'text-zinc-500' },
}

export function taskStatus(status: string): StatusMeta {
  return TASK_STATUS[status] ?? { label: status, dot: 'bg-zinc-500', text: 'text-zinc-400' }
}

export const PROJECT_STATUS: Record<string, StatusMeta> = {
  interviewing: { label: '需求訪談中', dot: 'bg-sky-400', text: 'text-sky-300' },
  awaiting_answers: { label: '等你回答', dot: 'bg-amber-400', text: 'text-amber-300' },
  awaiting_spec_approval: { label: '規格待簽核', dot: 'bg-amber-400', text: 'text-amber-300' },
  planning: { label: '規劃中', dot: 'bg-sky-400', text: 'text-sky-300' },
  awaiting_plan_approval: { label: '計畫待簽核', dot: 'bg-amber-400', text: 'text-amber-300' },
  active: { label: '進行中', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  awaiting_approval: { label: '待驗收', dot: 'bg-amber-400', text: 'text-amber-300' },
  blocked: { label: '已暫停', dot: 'bg-zinc-500', text: 'text-zinc-400' },
  done: { label: '完工', dot: 'bg-violet-400', text: 'text-violet-300' },
  cancelled: { label: '已取消', dot: 'bg-zinc-600', text: 'text-zinc-500' },
}

export function projectStatus(status: string): StatusMeta {
  return PROJECT_STATUS[status] ?? { label: status, dot: 'bg-zinc-500', text: 'text-zinc-400' }
}

/** Kanban columns for the tasks page (groups of raw statuses). */
export const TASK_COLUMNS: Array<{ key: string; title: string; statuses: string[]; accent: string }> = [
  { key: 'queued', title: '排隊中', statuses: ['draft', 'planned', 'queued'], accent: 'bg-sky-400' },
  { key: 'running', title: '進行中', statuses: ['running', 'rejected', 'failed'], accent: 'bg-emerald-400' },
  { key: 'review', title: '驗收中', statuses: ['review'], accent: 'bg-violet-400' },
  { key: 'done', title: '完成', statuses: ['done'], accent: 'bg-zinc-400' },
  { key: 'attention', title: '需要注意', statuses: ['dead_letter', 'blocked'], accent: 'bg-red-400' },
]
