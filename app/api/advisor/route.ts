import { NextRequest, NextResponse } from 'next/server'
import {
  chatComplete,
  listModels,
  DEFAULT_ADVISOR_MODEL,
  PREFERRED_ADVISOR_MODELS,
  type ChatMessage,
} from '@/lib/openaiCompat'

// The monitoring advisor ("阿督"): reads the whole company's live state and
// discusses/reports to the boss. It has NO tools and creates NO tasks — a
// read-only advisor. Runs on the free OpenAI-compatible endpoint (glm-5.2), so
// it never spends Claude budget and can't affect deliverable quality.
export const maxDuration = 60

interface EngineOverview {
  ok?: boolean
  tasksByStatus?: Record<string, number>
  projects?: Array<{
    name: string
    status: string
    total_milestones?: number
    done_milestones?: number
    active_milestone?: string | null
    total_cost_usd?: number
    trust_level?: string
  }>
  employees?: Array<{ role: string; displayName: string; state: string; currentTask?: string | null }>
  todayCostUsd?: number
  todayDoneTasks?: number
  pendingDecisions?: number
}

async function fetchOverview(): Promise<EngineOverview | null> {
  const origin = process.env.AI_OFFICE_ENGINE_ORIGIN ?? 'http://127.0.0.1:8890'
  const secret = process.env.AI_OFFICE_SECRET?.trim()
  try {
    const res = await fetch(`${origin}/overview`, {
      headers: secret ? { Authorization: `Bearer ${secret}` } : {},
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return null
    return (await res.json()) as EngineOverview
  } catch {
    return null
  }
}

function buildContext(ov: EngineOverview | null): string {
  if (!ov?.ok) return '(目前拿不到公司資料——引擎可能離線,請先跟老闆說明這點。)'
  const money = (n: number | undefined) => `$${(n ?? 0).toFixed(2)}`
  const projects =
    (ov.projects ?? [])
      .map(
        (p) =>
          `- ${p.name}【${p.status}】里程碑 ${p.done_milestones ?? 0}/${p.total_milestones ?? 0}` +
          `,進行中:${p.active_milestone ?? '無'},累計花費 ${money(p.total_cost_usd)},信任檔位 ${p.trust_level ?? '?'}`,
      )
      .join('\n') || '(目前沒有專案)'
  const employees =
    (ov.employees ?? [])
      .map((e) => `- ${e.displayName}(${e.role}):${e.state === 'working' ? '忙碌 — ' + (e.currentTask ?? '') : '閒置'}`)
      .join('\n') || '(沒有員工資料)'
  return [
    `今日完成任務 ${ov.todayDoneTasks ?? 0} 件,今日花費 ${money(ov.todayCostUsd)},待老闆簽核的決策 ${ov.pendingDecisions ?? 0} 件。`,
    `任務狀態分佈:${JSON.stringify(ov.tasksByStatus ?? {})}`,
    `專案:\n${projects}`,
    `員工:\n${employees}`,
  ].join('\n\n')
}

const SYSTEM_PROMPT = `你是「阿督」,AI Office 的資深監工顧問。
你的職責:綜觀全公司所有專案與員工狀況,跟老闆討論、匯報、給建議。
你不寫程式、不執行任何操作、不建立或指派任務——你是純顧問,只看與說。
風格:繁體中文、口語、精簡但有洞察;老闆是非工程背景的產品人,講人話,少用術語。
根據下面提供的即時公司狀況回答。資料不足就老實說「目前看不到」,絕不編造數字或進度。`

// Model id is a bare token (letters, digits, dot, dash, slash) — reject anything
// else so a request body can't smuggle arbitrary content into the API call.
const MODEL_ID = /^[A-Za-z0-9._/-]{1,64}$/

// List the models the endpoint currently serves (for the picker). Falls back to
// the curated preferred list if the live fetch fails.
export async function GET() {
  const live = await listModels()
  const models = live.length > 0 ? live : [...PREFERRED_ADVISOR_MODELS]
  return NextResponse.json({ models, default: DEFAULT_ADVISOR_MODEL })
}

export async function POST(req: NextRequest) {
  try {
    const { message, history, model } = (await req.json()) as {
      message?: string
      history?: ChatMessage[]
      model?: string
    }
    if (!message?.trim()) {
      return NextResponse.json({ error: '請輸入內容' }, { status: 400 })
    }
    const chosen = typeof model === 'string' && MODEL_ID.test(model.trim())
      ? model.trim()
      : DEFAULT_ADVISOR_MODEL

    const overview = await fetchOverview()
    const recent = Array.isArray(history) ? history.slice(-6) : []
    const messages: ChatMessage[] = [
      { role: 'system', content: `${SYSTEM_PROMPT}\n\n【即時公司狀況】\n${buildContext(overview)}` },
      ...recent,
      { role: 'user', content: message.trim() },
    ]

    const reply = await chatComplete(messages, { model: chosen, maxTokens: 900 })
    return NextResponse.json({ reply, model: chosen, engineOnline: Boolean(overview?.ok) })
  } catch (err) {
    console.error('Advisor error:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : '發生錯誤' }, { status: 500 })
  }
}
