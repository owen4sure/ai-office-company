'use client'
import { useState, useRef, useEffect } from 'react'
import { AgentId, DmChatMessage, UploadedFile } from '@/types'
import FileUploadButton from '@/components/ui/FileUploadButton'

const AGENT_EMOJI: Record<AgentId, string> = {
  manager: '👔', coder: '💻', qa: '🔍',
  designer: '🎨', scribe: '📝', uxTester: '📱',
  researcher: '🔬', devops: '🚀', writer: '✍️',
}
const AGENT_ROLE: Record<AgentId, string> = {
  manager: '專案經理', coder: '工程師', qa: 'QA 測試員',
  designer: 'UI/UX 設計師', scribe: '文件管理員', uxTester: 'UX 體驗測試',
  researcher: '技術研究員', devops: 'DevOps 工程師', writer: '內容寫手',
}
const AGENT_ACCENT: Record<AgentId, string> = {
  manager: '#8b5cf6', coder: '#10b981', qa: '#f59e0b',
  designer: '#ec4899', scribe: '#d1d5db', uxTester: '#06b6d4',
  researcher: '#14b8a6', devops: '#a855f7', writer: '#f97316',
}

interface Props {
  agentId: AgentId
  agentName: string
  taskId: string | null
  latestSummary: string
  projectDir?: string
  agentNames: Record<AgentId, string>
  messages: DmChatMessage[]
  onMessagesChange: (msgs: DmChatMessage[] | ((prev: DmChatMessage[]) => DmChatMessage[])) => void
  onClose: () => void
  onNameChange: (agentId: AgentId, name: string) => void
}

export default function DMPanel({
  agentId, agentName, taskId, latestSummary, projectDir, agentNames,
  messages, onMessagesChange, onClose, onNameChange,
}: Props) {
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [editingName, setEditingName] = useState(false)
  const [attachedFiles, setAttachedFiles] = useState<UploadedFile[]>([])
  const [nameInput, setNameInput] = useState(agentName)
  const bottomRef = useRef<HTMLDivElement>(null)

  const accent = AGENT_ACCENT[agentId]
  const emoji = AGENT_EMOJI[agentId]

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const sendMessage = async () => {
    if (!input.trim() || loading) return
    const msg = input.trim()
    const filesToSend = attachedFiles.length > 0 ? attachedFiles : undefined
    setInput('')
    setAttachedFiles([])

    const userMsg: DmChatMessage = { from: 'user', content: msg, timestamp: Date.now() }
    const streamMsg: DmChatMessage = { from: agentId, content: '', timestamp: Date.now(), streaming: true }
    onMessagesChange(prev => [...prev, userMsg, streamMsg])
    setLoading(true)

    try {
      const res = await fetch('/api/dm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: taskId ?? 'dm-standalone', agentId, message: msg, agentNames, summary: latestSummary, files: filesToSend, projectDir }),
      })
      if (!res.body) throw new Error('No body')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parts = buffer.split('\n\n')
        buffer = parts.pop() ?? ''
        for (const part of parts) {
          const line = part.replace(/^data: /, '').trim()
          if (!line) continue
          try {
            const data = JSON.parse(line)
            if (data.chunk) {
              onMessagesChange(prev => {
                const updated = [...prev]
                const last = updated[updated.length - 1]
                if (last?.from === agentId && last.streaming) {
                  return [...updated.slice(0, -1), { ...last, content: last.content + data.chunk }]
                }
                return updated
              })
            }
          } catch { /* skip */ }
        }
      }
    } catch {
      onMessagesChange(prev => {
        const updated = [...prev]
        const last = updated[updated.length - 1]
        if (last?.from === agentId && last.streaming) {
          return [...updated.slice(0, -1), { ...last, content: '連線錯誤，請稍後再試。', streaming: false }]
        }
        return updated
      })
    } finally {
      queueMicrotask(() => {
        onMessagesChange(prev => {
          const updated = [...prev]
          const last = updated[updated.length - 1]
          if (last?.from === agentId && last.streaming) {
            return [...updated.slice(0, -1), { ...last, streaming: false }]
          }
          return updated
        })
      })
      setLoading(false)
    }
  }

  const saveName = () => {
    if (nameInput.trim()) onNameChange(agentId, nameInput.trim())
    setEditingName(false)
  }

  return (
    <div className="fixed bottom-4 right-4 z-50" style={{ width: '340px', height: '460px' }}>
      <style>{`
        .dm-panel-glass {
          animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
          background: linear-gradient(135deg, rgba(13, 17, 30, 0.97) 0%, rgba(10, 15, 28, 0.97) 100%);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          border: 1px solid ${accent}30;
          box-shadow:
            0 4px 6px rgba(0,0,0,0.1),
            0 12px 40px rgba(0,0,0,0.4),
            0 0 0 1px ${accent}10,
            inset 0 1px 0 rgba(255,255,255,0.05);
        }
        .dm-header-glass {
          background: linear-gradient(135deg, ${accent}12 0%, ${accent}06 100%);
          border-bottom: 1px solid ${accent}25;
        }
        .dm-user-bubble {
          background: linear-gradient(135deg, ${accent}28 0%, ${accent}14 100%);
          border: 1px solid ${accent}35;
          animation: messageFadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .dm-agent-bubble {
          background: rgba(31, 41, 55, 0.7);
          border: 1px solid rgba(255,255,255,0.07);
          animation: messageFadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .dm-input-field {
          background: rgba(15, 23, 42, 0.8);
          border: 1px solid rgba(255,255,255,0.08);
          transition: border-color 0.15s, box-shadow 0.15s;
        }
        .dm-input-field:focus {
          border-color: ${accent}70;
          box-shadow: 0 0 0 2px ${accent}20, 0 2px 8px ${accent}15;
          outline: none;
        }
        .dm-send-btn {
          background: linear-gradient(135deg, ${accent} 0%, ${accent}cc 100%);
          transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .dm-send-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 4px 16px ${accent}50;
        }
        .dm-send-btn:active:not(:disabled) {
          transform: scale(0.95);
        }
        .dm-close-btn:hover {
          background: rgba(255,255,255,0.08);
          color: white;
        }
      `}</style>

      <div className="dm-panel-glass w-full h-full rounded-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="dm-header-glass flex items-center gap-2 p-3 shrink-0">
          <span className="text-xl">{emoji}</span>
          <div className="flex-1 min-w-0">
            {editingName ? (
              <div className="flex items-center gap-1">
                <input
                  className="bg-gray-800/80 text-white text-sm px-2 py-0.5 rounded w-28 border focus:outline-none"
                  style={{ borderColor: `${accent}60` }}
                  value={nameInput}
                  onChange={e => setNameInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && saveName()}
                  autoFocus
                />
                <button onClick={saveName} className="text-xs transition-colors" style={{ color: accent }}>✓</button>
                <button onClick={() => setEditingName(false)} className="text-gray-500 hover:text-gray-300 text-xs transition-colors">✕</button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-white text-sm truncate">{agentName}</span>
                <button
                  onClick={() => { setNameInput(agentName); setEditingName(true) }}
                  className="text-gray-600 hover:text-gray-400 text-xs transition-colors shrink-0"
                  title="修改名字"
                >
                  ✏️
                </button>
              </div>
            )}
            <span className="text-xs" style={{ color: `${accent}bb` }}>{AGENT_ROLE[agentId]}</span>
          </div>
          {messages.length > 0 && !loading && (
            <button
              onClick={() => onMessagesChange([])}
              className="dm-close-btn text-gray-500 text-xs w-7 h-7 flex items-center justify-center rounded-lg transition-all"
              title="清空對話（不影響記憶）"
            >
              🗑
            </button>
          )}
          <button
            onClick={onClose}
            className="dm-close-btn text-gray-500 text-lg leading-none w-7 h-7 flex items-center justify-center rounded-lg transition-all"
          >
            ×
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2 text-sm min-h-0">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center gap-2 opacity-60">
              <span className="text-3xl">{emoji}</span>
              <div className="text-gray-500 text-xs">點擊私訊 {agentName}</div>
            </div>
          )}
          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.from === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-xl px-3 py-2 text-xs whitespace-pre-wrap break-words ${
                msg.from === 'user' ? 'dm-user-bubble text-white' : 'dm-agent-bubble text-gray-200'
              }`}>
                {msg.content
                  ? msg.content
                  : msg.streaming
                    ? <span className="text-gray-500 text-xs">思考中</span>
                    : '...'}
                {msg.streaming && <span className="animate-pulse ml-0.5" style={{ color: accent }}>▌</span>}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="p-3 border-t shrink-0 space-y-1.5" style={{ borderColor: `${accent}20` }}>
          {attachedFiles.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {attachedFiles.map((f, i) => (
                <span key={f.path} className="flex items-center gap-1 bg-gray-700/60 text-gray-300 text-xs px-1.5 py-0.5 rounded border border-gray-600/50">
                  <span className="truncate max-w-[100px]">{f.name}</span>
                  <button onClick={() => setAttachedFiles(prev => prev.filter((_, j) => j !== i))} className="text-gray-500 hover:text-red-400">✕</button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <FileUploadButton files={attachedFiles} onFilesChange={setAttachedFiles} disabled={loading} hideFileList />
            <input
              className="dm-input-field flex-1 text-white text-sm px-3 py-2 rounded-lg placeholder-gray-600"
              placeholder={`傳訊息給 ${agentName}...`}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
              disabled={loading}
            />
            <button
              onClick={sendMessage}
              disabled={loading || !input.trim()}
              className="dm-send-btn disabled:opacity-40 text-white px-3 py-2 rounded-lg text-sm font-bold"
            >
              ↑
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
