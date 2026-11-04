'use client'
import { useEffect, useRef, useState, useCallback } from 'react'
import { AgentEvent, AgentId } from '@/types'

interface Props {
  events: AgentEvent[]
  agentNames: Record<AgentId, string>
  onClear?: () => void
  clearing?: boolean
}

interface Archive {
  id: number
  savedAt: string
  summary: string
  messageCount: number
}

const AGENT_EMOJI: Record<string, string> = {
  manager: '👔', coder: '💻', qa: '🔍',
  designer: '🎨', scribe: '📝', uxTester: '📱', user: '👤',
}
const AGENT_COLORS: Record<string, string> = {
  manager: 'text-blue-400', coder: 'text-green-400', qa: 'text-red-400',
  designer: 'text-purple-400', scribe: 'text-yellow-400', uxTester: 'text-cyan-400', user: 'text-white',
}
const TYPE_LABELS: Record<string, string> = {
  task_assign: '📋 任務分派', complete: '✅ 完成', error: '❌ 錯誤',
  paused: '⏸ 暫停', resumed: '▶ 恢復', dm_reply: '💬 私訊', status: '', message: '',
}

export default function PublicChannel({ events, agentNames, onClear, clearing }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const [unread, setUnread] = useState(0)
  const [showArchives, setShowArchives] = useState(false)
  const [archives, setArchives] = useState<Archive[]>([])
  const isAtBottomRef = useRef(true)

  const checkBottom = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const threshold = 60
    isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < threshold
    if (isAtBottomRef.current) setUnread(0)
  }, [])

  useEffect(() => {
    if (events.length === 0) return
    if (isAtBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    } else {
      setUnread(n => n + 1)
    }
  }, [events])

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    setUnread(0)
    isAtBottomRef.current = true
  }

  const openArchives = () => {
    try {
      const stored = JSON.parse(localStorage.getItem('ai-office-archives') ?? '[]') as Archive[]
      setArchives(Array.isArray(stored) ? stored : [])
    } catch { setArchives([]) }
    setShowArchives(true)
  }

  // Truncate long code blocks but keep them visible
  const truncateCode = (text: string) =>
    text.replace(/```[\s\S]*?```/g, (match) => {
      const lines = match.split('\n')
      if (lines.length <= 6) return match
      return lines.slice(0, 5).join('\n') + '\n... (程式碼已省略) ...\n```'
    }).replace(/\n{3,}/g, '\n\n').trim()

  const getDisplayName = (id: string) => id === 'user' ? '你' : (agentNames[id as AgentId] ?? id)
  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700 shrink-0">
        <span className="text-green-400">●</span>
        <span className="font-semibold text-white text-sm">公共頻道</span>
        <span className="text-gray-500 text-xs ml-auto">{events.length} 則訊息</span>
        <button
          onClick={openArchives}
          title="查看歷史記錄"
          className="text-gray-500 hover:text-blue-400 transition-colors text-xs px-1.5 py-0.5 rounded"
        >
          📚
        </button>
        {onClear && events.length > 0 && (
          <button
            onClick={onClear}
            disabled={clearing}
            title="讓 Memo 儲存摘要後清除頻道"
            className="text-gray-500 hover:text-red-400 disabled:opacity-40 transition-colors text-xs px-1.5 py-0.5 rounded"
          >
            {clearing ? '📝...' : '🗑'}
          </button>
        )}
      </div>

      {/* Scrollable message list */}
      <div
        ref={scrollRef}
        onScroll={checkBottom}
        className="flex-1 overflow-y-auto p-3 space-y-2 text-sm"
      >
        {events.length === 0 && (
          <div className="text-gray-600 text-center py-8 text-xs">
            輸入任務後，辦公室就會開始運作...
          </div>
        )}

        {events.map((event, i) => {
          if (event.type === 'status') {
            return (
              <div key={i} className="text-gray-600 text-xs text-center py-0.5">
                {event.content}
              </div>
            )
          }

          const typeLabel = TYPE_LABELS[event.type]
          const name = getDisplayName(event.from)
          const emoji = AGENT_EMOJI[event.from] ?? '🤖'
          const colorClass = AGENT_COLORS[event.from] ?? 'text-gray-300'

          return (
            <div key={i} className={`rounded-lg p-2.5 ${
              event.type === 'complete'    ? 'bg-green-900/20 border border-green-800/30' :
              event.type === 'error'       ? 'bg-red-900/20 border border-red-800/30' :
              event.type === 'task_assign' ? 'bg-blue-900/20 border border-blue-800/30' :
              event.type === 'paused'      ? 'bg-yellow-900/20 border border-yellow-800/30' :
              'bg-gray-800/40'
            }`}>
              <div className="flex items-center gap-1.5 mb-1">
                <span className="text-sm">{emoji}</span>
                <span className={`font-semibold text-xs ${colorClass}`}>{name}</span>
                {event.to !== 'all' && event.to !== 'user' && (
                  <span className="text-gray-500 text-xs">→ {getDisplayName(event.to as string)}</span>
                )}
                {typeLabel && <span className="text-gray-500 text-xs">{typeLabel}</span>}
                <span className="text-gray-600 text-xs ml-auto">{formatTime(event.timestamp)}</span>
              </div>
              <div className="text-gray-300 text-xs leading-relaxed whitespace-pre-wrap break-words">
                {event.type === 'message' ? truncateCode(event.content) : event.content}
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      {/* Unread badge */}
      {unread > 0 && (
        <div className="shrink-0 px-3 py-1.5 border-t border-gray-700">
          <button
            onClick={scrollToBottom}
            className="w-full text-xs bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-700/40 rounded-lg py-1.5 transition-colors"
          >
            ↓ {unread} 則新訊息
          </button>
        </div>
      )}

      {/* Archive Viewer Modal */}
      {showArchives && (
        <div className="absolute inset-0 z-10 bg-gray-950/95 flex flex-col">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700 shrink-0">
            <span className="text-blue-400">📚</span>
            <span className="font-semibold text-white text-sm">歷史記錄</span>
            <span className="text-gray-500 text-xs ml-auto">{archives.length} 則</span>
            <button onClick={() => setShowArchives(false)} className="text-gray-500 hover:text-white text-lg leading-none ml-2">✕</button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {archives.length === 0 && (
              <div className="text-gray-600 text-center text-xs py-8">
                還沒有歷史記錄<br />清除頻道時 Memo 會自動存檔
              </div>
            )}
            {archives.map((a) => (
              <div key={a.id} className="bg-gray-800/60 border border-gray-700 rounded-lg p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400">{a.savedAt}</span>
                  <span className="text-xs text-gray-600">{a.messageCount} 則訊息</span>
                </div>
                <div className="text-xs text-gray-300 leading-relaxed whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
                  {a.summary}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
