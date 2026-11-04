'use client'

import { useEffect, useRef, useState } from 'react'
import { Eye, Send } from 'lucide-react'
import { Card, CardHeader, EmptyState, inputCls, primaryBtn } from '../ui'

interface Msg {
  role: 'user' | 'assistant'
  content: string
}

const SUGGESTIONS = [
  '現在整間公司狀況如何?',
  '哪個專案最該優先處理?為什麼?',
  '有沒有卡住或該擔心的地方?',
  '今天花了多少?值得嗎?',
]

const MODEL_STORAGE_KEY = 'ai-office.advisor.model'

export function AdvisorPage() {
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState<string>('')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy])

  // Load the live model list; keep the user's last choice if still available.
  useEffect(() => {
    let alive = true
    fetch('/api/advisor')
      .then((r) => r.json())
      .then((d: { models?: string[]; default?: string }) => {
        if (!alive || !Array.isArray(d.models) || d.models.length === 0) return
        setModels(d.models)
        const saved = typeof window !== 'undefined' ? window.localStorage.getItem(MODEL_STORAGE_KEY) : null
        setModel(saved && d.models.includes(saved) ? saved : d.default ?? d.models[0])
      })
      .catch(() => null)
    return () => {
      alive = false
    }
  }, [])

  function pickModel(next: string) {
    setModel(next)
    try {
      window.localStorage.setItem(MODEL_STORAGE_KEY, next)
    } catch {
      /* ignore storage failures */
    }
  }

  async function send(text: string) {
    const content = text.trim()
    if (!content || busy) return
    setError(null)
    const history = messages.slice(-6)
    const next = [...messages, { role: 'user' as const, content }]
    setMessages(next)
    setInput('')
    setBusy(true)
    try {
      const res = await fetch('/api/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: content, history, model: model || undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error ?? '阿督暫時沒回應')
      setMessages((m) => [...m, { role: 'assistant', content: data.reply as string }])
    } catch (err) {
      setError(err instanceof Error ? err.message : '發生錯誤')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="flex h-[calc(100vh-140px)] flex-col">
      <CardHeader
        title="阿督 · 監工顧問"
        hint="綜觀全部專案跟你討論匯報,不做事、不碰程式(免費模型,不花 Claude 額度)"
        right={
          models.length > 0 ? (
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-500">
              模型
              <select
                value={model}
                onChange={(e) => pickModel(e.target.value)}
                className={`${inputCls} py-1 text-[12px]`}
                title="有些模型偶爾會連不上,換一個即可"
              >
                {models.map((m) => (
                  <option key={m} value={m} className="bg-[#111114]">
                    {m}
                  </option>
                ))}
              </select>
            </label>
          ) : undefined
        }
      />

      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="pt-6">
            <EmptyState
              icon={<Eye size={16} />}
              title="問問阿督公司現在怎麼樣"
              hint="他看得到所有專案、任務、員工跟花費,可以幫你判斷該關心什麼。"
            />
            <div className="mx-auto mt-4 flex max-w-md flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-full border border-white/[0.09] px-3 py-1.5 text-[12px] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-zinc-200"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div
                className={
                  m.role === 'user'
                    ? 'max-w-[80%] rounded-lg bg-[#5e6ad2] px-3 py-2 text-[13px] leading-relaxed text-white'
                    : 'max-w-[85%] whitespace-pre-wrap rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[13px] leading-relaxed text-zinc-200'
                }
              >
                {m.content}
              </div>
            </div>
          ))
        )}
        {busy && <div className="text-[12px] text-zinc-500">阿督思考中…</div>}
        {error && <div className="text-[12px] text-red-400">⚠ {error}</div>}
      </div>

      <div className="flex items-center gap-2 border-t border-white/[0.06] px-4 py-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send(input)
            }
          }}
          placeholder="問阿督公司現在的狀況…"
          className={`${inputCls} flex-1`}
          disabled={busy}
        />
        <button onClick={() => send(input)} disabled={busy || !input.trim()} className={primaryBtn}>
          <Send size={13} />
          送出
        </button>
      </div>
    </Card>
  )
}
