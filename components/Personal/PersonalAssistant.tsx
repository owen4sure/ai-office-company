'use client'
import { useState, useRef, useEffect, useCallback } from 'react'
import { UploadedFile } from '@/types'
import FileUploadButton from '@/components/ui/FileUploadButton'

// ─── Types ────────────────────────────────────────────────────────────────────

interface Message {
  role: 'user' | 'assistant'
  content: string
  categories?: string[]
  timestamp: number
}

interface Entry {
  raw: string
  content: string
  date: string | null
  expired: boolean
}

// ─── Constants ────────────────────────────────────────────────────────────────

const CATEGORIES = [
  { id: 'people',    label: '👥 人物',   desc: '人名、關係' },
  { id: 'events',    label: '📅 行事曆', desc: '有日期的行程' },
  { id: 'reminders', label: '🔔 提醒',   desc: '提醒事項' },
  { id: 'tasks',     label: '✅ 任務',   desc: '待辦清單' },
  { id: 'notes',     label: '📝 筆記',   desc: '重要筆記' },
]

const WORKSPACE_PERSONAL = '~/.ai-office-workspace/personal/data'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function parseEntries(markdown: string): Entry[] {
  const today = new Date().toISOString().split('T')[0]
  return markdown
    .split('\n')
    .filter(line => /^\s*-\s+\S/.test(line))
    .map(line => {
      const text = line.replace(/^\s*-\s+/, '').trim()
      const dateMatch = text.match(/^\[(\d{4}-\d{2}-\d{2})\]\s*(.+)/)
      const date = dateMatch?.[1] ?? null
      const content = dateMatch?.[2] ?? text
      return { raw: line, content, date, expired: date !== null && date < today }
    })
}

// ─── Data Panel ──────────────────────────────────────────────────────────────

function DataPanel() {
  const [activeTab, setActiveTab] = useState('events')
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState(false)

  const cat = CATEGORIES.find(c => c.id === activeTab)!
  const filePath = `${WORKSPACE_PERSONAL}/${activeTab}.md`

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/files?action=read&path=${encodeURIComponent(filePath)}`)
      if (res.status === 404) { setEntries([]); return }
      const data = await res.json()
      setEntries(data.content ? parseEntries(data.content) : [])
    } catch {
      setEntries([])
    } finally {
      setLoading(false)
    }
  }, [filePath])

  useEffect(() => { load() }, [load])

  const deleteEntry = async (entry: Entry) => {
    try {
      const res = await fetch(`/api/files?action=read&path=${encodeURIComponent(filePath)}`)
      const data = await res.json()
      if (!data.content) return
      const updated = data.content.split('\n').filter((l: string) => l !== entry.raw).join('\n')
      await fetch('/api/files', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath, content: updated }),
      })
      load()
    } catch { /* ignore */ }
  }

  const clearExpired = async () => {
    try {
      const res = await fetch(`/api/files?action=read&path=${encodeURIComponent(filePath)}`)
      const data = await res.json()
      if (!data.content) return
      const today = new Date().toISOString().split('T')[0]
      const updated = data.content.split('\n').filter((l: string) => {
        const m = l.match(/\[(\d{4}-\d{2}-\d{2})\]/)
        return !m || m[1] >= today
      }).join('\n')
      await fetch('/api/files', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath, content: updated }),
      })
      load()
    } catch { /* ignore */ }
  }

  const expiredCount = entries.filter(e => e.expired).length
  const activeEntries = entries.filter(e => !e.expired)

  return (
    <div className="flex flex-col h-full">
      {/* Category tabs */}
      <div className="flex border-b border-gray-700 shrink-0 overflow-x-auto">
        {CATEGORIES.map(c => (
          <button
            key={c.id}
            onClick={() => setActiveTab(c.id)}
            className={`px-2.5 py-2 text-xs whitespace-nowrap transition-colors border-b-2 ${
              activeTab === c.id
                ? 'text-violet-300 border-violet-500'
                : 'text-gray-500 hover:text-gray-300 border-transparent'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Entry list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {loading && (
          <div className="text-center text-gray-600 text-xs py-6">載入中...</div>
        )}

        {!loading && entries.length === 0 && (
          <div className="text-center text-gray-600 text-xs py-8 space-y-1">
            <div className="text-2xl opacity-40">{cat.label.split(' ')[0]}</div>
            <div>還沒有{cat.label.split(' ')[1]}記錄</div>
            <div className="text-gray-700">和助手說話時他會自動分類儲存</div>
          </div>
        )}

        {/* Active entries */}
        {activeEntries.map((entry, i) => (
          <div
            key={i}
            className="flex items-start gap-2 p-2.5 rounded-lg bg-gray-800/60 border border-gray-700/50 group"
          >
            <div className="flex-1 min-w-0">
              {entry.date && (
                <div className="text-xs text-violet-400 font-mono mb-0.5">
                  📅 {entry.date}
                </div>
              )}
              <div className="text-gray-200 text-xs leading-relaxed break-words">
                {entry.content}
              </div>
            </div>
            <button
              onClick={() => deleteEntry(entry)}
              className="opacity-0 group-hover:opacity-100 text-gray-600 hover:text-red-400 transition-all shrink-0 pt-0.5 text-sm leading-none"
              title="刪除"
            >
              ×
            </button>
          </div>
        ))}

        {/* Expired entries (collapsed section) */}
        {expiredCount > 0 && (
          <div className="mt-2 space-y-1.5">
            <div className="text-xs text-gray-600 flex items-center gap-1">
              <span className="flex-1 h-px bg-gray-800" />
              <span>⌛ {expiredCount} 筆已過期</span>
              <span className="flex-1 h-px bg-gray-800" />
            </div>
            {entries.filter(e => e.expired).map((entry, i) => (
              <div
                key={i}
                className="flex items-start gap-2 p-2 rounded-lg bg-gray-800/20 border border-gray-700/20 group opacity-50"
              >
                <div className="flex-1 min-w-0">
                  {entry.date && (
                    <div className="text-xs text-red-600 font-mono mb-0.5">
                      {entry.date} 已過期
                    </div>
                  )}
                  <div className="text-gray-400 text-xs break-words line-through">
                    {entry.content}
                  </div>
                </div>
                <button
                  onClick={() => deleteEntry(entry)}
                  className="opacity-0 group-hover:opacity-100 text-gray-600 hover:text-red-400 transition-all shrink-0 text-sm leading-none"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer: clear expired */}
      {expiredCount > 0 && (
        <div className="px-3 pb-3 shrink-0">
          <button
            onClick={clearExpired}
            className="w-full text-xs bg-red-900/20 hover:bg-red-800/30 text-red-500 py-1.5 rounded-lg border border-red-900/40 transition-colors"
          >
            🗑 清除 {expiredCount} 筆過期記錄
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

interface PanelProps {
  open: boolean
  onToggle: () => void
}

export default function PersonalAssistant({ open, onToggle }: PanelProps) {
  const [view, setView] = useState<'chat' | 'data'>('chat')
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [attachedFiles, setAttachedFiles] = useState<UploadedFile[]>([])
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, open])

  useEffect(() => {
    if (open && view === 'chat') setTimeout(() => inputRef.current?.focus(), 150)
  }, [open, view])

  async function send() {
    const msg = input.trim()
    if (!msg || loading) return
    const filesToSend = attachedFiles.length > 0 ? attachedFiles : undefined
    setInput('')
    setAttachedFiles([])

    setMessages(prev => [...prev, { role: 'user', content: msg, timestamp: Date.now() }])
    setLoading(true)

    try {
      const res = await fetch('/api/personal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, files: filesToSend }),
      })
      const data = await res.json()
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: data.response ?? data.error ?? '發生錯誤',
        categories: data.categories,
        timestamp: Date.now(),
      }])
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', content: '連線錯誤，請稍後再試', timestamp: Date.now() }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {/* Panel */}
      {open && (
        <div className="fixed bottom-20 right-5 z-50 w-80 h-[500px] rounded-2xl flex flex-col overflow-hidden" style={{
          background: 'linear-gradient(135deg, rgba(13,10,35,0.97) 0%, rgba(10,8,30,0.97) 100%)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          border: '1px solid rgba(139,92,246,0.3)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.5), 0 0 0 1px rgba(139,92,246,0.1), inset 0 1px 0 rgba(255,255,255,0.05)',
          animation: 'slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
        }}>
          {/* Header */}
          <div className="flex items-center gap-2 px-3 py-2.5 border-b shrink-0" style={{
            background: 'linear-gradient(135deg, rgba(139,92,246,0.15) 0%, rgba(139,92,246,0.05) 100%)',
            borderColor: 'rgba(139,92,246,0.2)',
          }}>
            <span className="text-base">🧠</span>
            <span className="text-white font-semibold text-sm">波波</span>

            {/* View toggle */}
            <div className="ml-auto flex items-center gap-0.5 rounded-lg p-0.5" style={{ background: 'rgba(17,10,50,0.7)' }}>
              <button
                onClick={() => setView('chat')}
                className={`text-xs px-2.5 py-1 rounded-md transition-all ${
                  view === 'chat' ? 'text-white font-medium' : 'text-gray-500 hover:text-gray-300'
                }`}
                style={view === 'chat' ? {
                  background: 'linear-gradient(135deg, rgba(124,58,237,0.9) 0%, rgba(109,40,217,0.9) 100%)',
                  boxShadow: '0 2px 8px rgba(139,92,246,0.3)',
                } : {}}
              >
                對話
              </button>
              <button
                onClick={() => setView('data')}
                className={`text-xs px-2.5 py-1 rounded-md transition-all ${
                  view === 'data' ? 'text-white font-medium' : 'text-gray-500 hover:text-gray-300'
                }`}
                style={view === 'data' ? {
                  background: 'linear-gradient(135deg, rgba(124,58,237,0.9) 0%, rgba(109,40,217,0.9) 100%)',
                  boxShadow: '0 2px 8px rgba(139,92,246,0.3)',
                } : {}}
              >
                資料
              </button>
            </div>

            {view === 'chat' && messages.length > 0 && !loading && (
              <button
                onClick={() => setMessages([])}
                className="text-gray-600 hover:text-red-400 text-xs ml-1 transition-colors"
                title="清空對話（不影響已儲存的資料）"
              >
                🗑
              </button>
            )}
            <button onClick={onToggle} className="text-gray-600 hover:text-white text-lg ml-1 transition-colors">✕</button>
          </div>

          {/* Chat view */}
          {view === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {messages.length === 0 && (
                  <div className="text-center text-gray-600 text-xs mt-6 space-y-3">
                    <div className="text-3xl opacity-30">🧠</div>
                    <div className="text-gray-500">跟我說什麼都行，我會幫你分類記錄</div>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {CATEGORIES.map(c => (
                        <span key={c.id} className="text-xs bg-gray-800 text-gray-500 px-2 py-1 rounded-full">
                          {c.label}
                        </span>
                      ))}
                    </div>
                    <button
                      onClick={() => setView('data')}
                      className="text-xs text-violet-500 hover:text-violet-400 transition-colors underline"
                    >
                      → 查看已儲存的資料
                    </button>
                  </div>
                )}
                {messages.map((msg, i) => (
                  <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${
                        msg.role === 'user' ? 'rounded-br-sm' : 'rounded-bl-sm'
                      }`}
                      style={msg.role === 'user' ? {
                        background: 'linear-gradient(135deg, rgba(124,58,237,0.85) 0%, rgba(109,40,217,0.85) 100%)',
                        border: '1px solid rgba(139,92,246,0.4)',
                        color: '#fff',
                        animation: 'messageFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                      } : {
                        background: 'rgba(31,41,55,0.7)',
                        border: '1px solid rgba(255,255,255,0.07)',
                        color: '#e5e7eb',
                        animation: 'messageFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                    >
                      {msg.content}
                      {msg.categories && msg.categories.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {msg.categories.map(c => {
                            const cat = CATEGORIES.find(x => x.id === c)
                            return (
                              <span key={c} className="text-xs bg-violet-900/60 text-violet-300 px-1.5 py-0.5 rounded-full">
                                {cat?.label ?? c}
                              </span>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {loading && (
                  <div className="flex justify-start">
                    <div className="bg-gray-800 rounded-2xl rounded-bl-sm px-3 py-2 text-gray-400 flex items-center gap-1">
                      <span className="animate-pulse text-xs">●</span>
                      <span className="animate-pulse text-xs delay-75">●</span>
                      <span className="animate-pulse text-xs delay-150">●</span>
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              <div className="p-3 border-t border-gray-700 shrink-0">
                <FileUploadButton files={attachedFiles} onFilesChange={setAttachedFiles} disabled={loading} />
                <div className="flex gap-2 mt-1.5">
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
                    placeholder="說或問什麼都行..."
                    rows={2}
                    disabled={loading}
                    className="flex-1 text-white text-sm px-3 py-2 rounded-xl placeholder-gray-600 resize-none outline-none transition-all"
                    style={{
                      background: 'rgba(13,17,30,0.8)',
                      border: '1px solid rgba(139,92,246,0.2)',
                    }}
                    onFocus={e => {
                      e.target.style.borderColor = 'rgba(139,92,246,0.5)'
                      e.target.style.boxShadow = '0 0 0 2px rgba(139,92,246,0.1)'
                    }}
                    onBlur={e => {
                      e.target.style.borderColor = 'rgba(139,92,246,0.2)'
                      e.target.style.boxShadow = 'none'
                    }}
                  />
                  <button
                    onClick={send}
                    disabled={loading || !input.trim()}
                    className="w-10 disabled:opacity-40 text-white rounded-xl flex items-center justify-center font-bold transition-all"
                    style={{
                      background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
                      boxShadow: '0 2px 8px rgba(124,58,237,0.4)',
                    }}
                    onMouseEnter={e => {
                      if (!loading && input.trim()) {
                        (e.target as HTMLElement).style.transform = 'translateY(-1px)'
                        ;(e.target as HTMLElement).style.boxShadow = '0 4px 16px rgba(124,58,237,0.5)'
                      }
                    }}
                    onMouseLeave={e => {
                      (e.target as HTMLElement).style.transform = ''
                      ;(e.target as HTMLElement).style.boxShadow = '0 2px 8px rgba(124,58,237,0.4)'
                    }}
                  >
                    ↑
                  </button>
                </div>
                <div className="text-xs text-gray-700 mt-1.5 text-center">Enter 送出 · Shift+Enter 換行</div>
              </div>
            </>
          )}

          {/* Data view */}
          {view === 'data' && <DataPanel />}
        </div>
      )}
    </>
  )
}
