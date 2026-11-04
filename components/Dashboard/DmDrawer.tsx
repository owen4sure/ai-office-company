'use client'

import { useEffect, useRef, useState } from 'react'
import { engineApi, type DmMessage } from './api'
import { DropZone } from './DropZone'

export function DmDrawer({
  role,
  displayName,
  onClose,
}: {
  role: string
  displayName: string
  onClose: () => void
}) {
  const [messages, setMessages] = useState<DmMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    const load = () => {
      engineApi
        .dm(role)
        .then((r) => alive && setMessages(r.messages))
        .catch(() => null)
    }
    load()
    const timer = setInterval(load, 2000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [role])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'nearest' })
  }, [messages.length])

  const send = async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true)
    try {
      await engineApi.sendDm(role, content)
      setDraft('')
      setMessages((prev) => [
        ...prev,
        { id: `local-${Date.now()}`, ts: new Date().toISOString(), from_role: 'boss', to_role: role, content },
      ])
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#0f0f1c] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <div className="text-sm font-semibold text-gray-100">{displayName}</div>
            <div className="text-[10px] text-gray-500">私訊會排進他的任務佇列,回覆需要一點時間</div>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-200">✕</button>
        </header>

        <DropZone scope="role" id={role} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          {messages.length === 0 && (
            <p className="py-8 text-center text-xs text-gray-600">還沒聊過,說點什麼吧。</p>
          )}
          {messages.map((message) => {
            const mine = message.from_role === 'boss'
            return (
              <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                    mine
                      ? 'rounded-br-sm bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                      : 'rounded-bl-sm border border-white/10 bg-white/[0.04] text-gray-200'
                  }`}
                >
                  {message.content}
                </div>
              </div>
            )
          })}
          <div ref={bottomRef} />
        </div>
        </DropZone>

        <footer className="border-t border-white/10 p-3">
          <div className="flex gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send()
                }
              }}
              rows={2}
              placeholder={`私訊 ${displayName}…(Enter 送出)`}
              className="flex-1 resize-none rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-gray-100 outline-none focus:border-violet-500/50"
            />
            <button
              onClick={() => void send()}
              disabled={sending || !draft.trim()}
              className="rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-3 text-xs font-medium text-white transition hover:brightness-110 disabled:opacity-40"
            >
              送出
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
