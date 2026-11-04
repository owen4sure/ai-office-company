import type { OfficeEvent } from './api'

/** Render engine events as human-readable Chinese feed lines.
 *  Returns null for noise (progress ticks, raw tool calls). */

const ROLE_NAMES: Record<string, string> = {
  coo: 'COO 維維',
  pm: 'PM 沛沛',
  architect: '老石',
  coder: '阿碼',
  qa: '阿嚴',
  designer: '花花',
  researcher: '阿探',
  scribe: '小記',
  devops: '阿部',
  boss: '老闆',
}

export function roleName(role: string | null | undefined): string {
  if (!role) return '系統'
  return ROLE_NAMES[role] ?? role
}

const STATUS_NAMES: Record<string, string> = {
  queued: '排隊中',
  running: '進行中',
  review: '送驗收',
  rejected: '被退件',
  done: '完成 ✅',
  failed: '失敗',
  dead_letter: '卡死待處置 🚨',
  blocked: '暫停等待',
  cancelled: '取消',
  planned: '已排程',
}

export function eventToText(event: OfficeEvent): string | null {
  let payload: Record<string, unknown> = {}
  try {
    payload = JSON.parse(event.payload_json) as Record<string, unknown>
  } catch {
    /* keep empty */
  }
  const who = roleName(event.agent_role)

  switch (event.type) {
    case 'task_status_changed': {
      const to = String(payload.to ?? '')
      if (['planned', 'queued'].includes(to)) return null // noise
      return `任務狀態 → ${STATUS_NAMES[to] ?? to}${payload.reason ? `(${String(payload.reason)})` : ''}`
    }
    case 'qa_verdict': {
      const verdict = payload.verdict === 'pass' ? '通過 ✅' : '退件 ❌'
      return `阿嚴驗收:${verdict}${payload.reason ? ` — ${String(payload.reason).slice(0, 80)}` : ''}`
    }
    case 'arbitration_verdict':
      return `老石仲裁:${String(payload.decision)}`
    case 'message_sent':
      return `${who} → ${roleName(payload.to as string)}:${String(payload.preview ?? '').slice(0, 60)}`
    case 'teammate_consulted':
      return `有人請教 ${who}:${String(payload.question ?? '').slice(0, 60)}`
    case 'milestone_activated':
      return `里程碑啟動:${String(payload.title ?? '')}`
    case 'milestone_done':
      return `里程碑完成 🏁:${String(payload.title ?? '')}`
    case 'project_created':
      return `新專案成立:${String(payload.name ?? '')}`
    case 'plan_created':
      return `沛沛交出計畫(${String(payload.pipeline)},${String(payload.milestones)} 個里程碑)`
    case 'planning_started':
      return '沛沛開始規劃新專案'
    case 'planning_failed':
      return '⚠️ 規劃失敗'
    case 'project_status_changed':
      return `專案 → ${String(payload.status)}(${String(payload.reason ?? '')})`
    case 'decision_resolved':
      return `老闆裁決:${payload.approve ? '核准 ✅' : '駁回 ❌'}(${String(payload.kind)})`
    case 'session_started':
      return `${who} 開工(model: ${String(payload.model ?? '?')})`
    case 'agent_said': {
      const text = String(payload.text ?? '').trim()
      if (text.length < 12) return null
      return `${who}:${text.slice(0, 90)}${text.length > 90 ? '…' : ''}`
    }
    case 'run_error':
      return `⚠️ ${who} 執行出錯:${String(payload.error ?? '').slice(0, 80)}`
    case 'engine_started':
      return '引擎啟動'
    case 'qa_started':
      return '阿嚴開始驗收'
    case 'arbitration_started':
      return '三連拒 → 老石介入仲裁'
    // noise
    case 'run_progress':
    case 'tool_used':
    case 'run_started':
    case 'run_interrupted':
    case 'scheduler_started':
    case 'engine_stopping':
    case 'qa_skipped':
      return null
    default:
      return null
  }
}
