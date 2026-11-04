/**
 * Minimal client for the OpenAI-compatible aggregator (OPENAI_COMPAT_BASE_URL).
 * Used only for non-tool "back office" text jobs — the reporting advisor, and
 * later summaries/translations — so their cost never hits the Claude budget.
 * The tool-using AI employees stay on the Claude Agent SDK (quality-critical).
 */
export interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant'
  readonly content: string
}

interface ChatOptions {
  readonly model?: string
  readonly maxTokens?: number
  readonly signal?: AbortSignal
}

export const DEFAULT_ADVISOR_MODEL = 'glm-5.2'

/** Preferred order for the advisor model picker: known-good, discuss-friendly
 *  models first. Used to sort the live model list and as an offline fallback. */
export const PREFERRED_ADVISOR_MODELS: readonly string[] = [
  'glm-5.2',
  'Qwen--3.5-max',
  'Deepseek-v4-pro',
  'GLM5',
  'Minimax-m3',
  'Deepseek-v4-flash',
]

/** Fetch the models the endpoint currently serves. Returns [] on failure so the
 *  caller can fall back. Ordered with PREFERRED models first. */
export async function listModels(): Promise<string[]> {
  const key = process.env.OPENAI_COMPAT_API_KEY?.trim()
  const base = process.env.OPENAI_COMPAT_BASE_URL?.trim()?.replace(/\/+$/, '')
  if (!key || !base) return []
  try {
    const res = await fetch(`${base}/v1/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return []
    const data = (await res.json()) as { data?: Array<{ id?: string }> }
    const ids = (data.data ?? []).map((m) => m.id).filter((id): id is string => Boolean(id))
    const rank = (id: string) => {
      const i = PREFERRED_ADVISOR_MODELS.indexOf(id)
      return i === -1 ? PREFERRED_ADVISOR_MODELS.length : i
    }
    return ids.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  } catch {
    return []
  }
}

export async function chatComplete(messages: ChatMessage[], opts: ChatOptions = {}): Promise<string> {
  const key = process.env.OPENAI_COMPAT_API_KEY?.trim()
  const base = process.env.OPENAI_COMPAT_BASE_URL?.trim()?.replace(/\/+$/, '')
  if (!key || !base) {
    throw new Error('尚未設定 OPENAI_COMPAT_API_KEY / OPENAI_COMPAT_BASE_URL')
  }

  const res = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: opts.model ?? DEFAULT_ADVISOR_MODEL,
      messages,
      max_tokens: opts.maxTokens ?? 800,
    }),
    signal: opts.signal ?? AbortSignal.timeout(60_000),
  })

  if (!res.ok) {
    throw new Error(`模型服務回應 ${res.status}`)
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = data?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('模型沒有回覆內容')
  }
  return content.trim()
}
