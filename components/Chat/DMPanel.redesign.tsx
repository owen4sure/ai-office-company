'use client'
import { useState, useRef, useEffect } from 'react'
import { AgentId, DmChatMessage, UploadedFile } from '@/types'

const AGENT_EMOJI: Record<AgentId, string> = {
  manager: '👔', coder: '💻', qa: '🔍',
  designer: '🎨', scribe: '📝', uxTester: '📱',
  researcher: '🔬', devops: '🚀', writer: '✍️',
}

const AGENT_ACCENT: Record<AgentId, string> = {
  manager: '#8b5cf6', coder: '#10b981', qa: '#f59e0b',
  designer: '#ec4899', scribe: '#d1d5db', uxTester: '#06b6d4',
  researcher: '#14b8a6', devops: '#a855f7', writer: '#f97316',
}

interface Props {
  agentId: AgentId
  agentName: string
  messages: DmChatMessage[]
  onClose: () => void
}

export default function DMPanel({ agentId, agentName, messages, onClose }: Props) {
  const [input, setInput] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const accentColor = AGENT_ACCENT[agentId]
  const emoji = AGENT_EMOJI[agentId]

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
      <style>{`
        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes messageFadeIn {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .dm-panel {
          animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .dm-message {
          animation: messageFadeIn 0.25s ease-out;
        }

        .user-message {
          background: linear-gradient(135deg, rgba(139, 92, 246, 0.2) 0%, rgba(59, 130, 246, 0.1) 100%);
          border: 1px solid rgba(139, 92, 246, 0.3);
        }

        .agent-message {
          background: rgba(31, 41, 55, 0.6);
          border: 1px solid rgba(139, 92, 246, 0.15);
        }

        .dm-input:focus {
          border-color: ${accentColor};
          box-shadow: 0 0 0 2px ${accentColor}20, 0 4px 12px ${accentColor}15;
        }
      `}</style>

      <div
        className="dm-panel w-full max-w-md h-[600px] flex flex-col rounded-2xl overflow-hidden"
        style={{
          background: 'linear-gradient(135deg, rgba(17, 24, 39, 0.98) 0%, rgba(15, 23, 42, 0.98) 100%)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(139, 92, 246, 0.25)',
          boxShadow: `0 8px 32px rgba(0,0,0,0.3), 0 0 1px ${accentColor}20`,
        }}
      >
        {/* Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between shrink-0"
          style={{
            borderColor: `${accentColor}25`,
            background: `linear-gradient(135deg, ${accentColor}10 0%, ${accentColor}05 100%)`,
          }}
        >
          <div className="flex items-center gap-3">
            <span className="text-2xl">{emoji}</span>
            <div>
              <div className="font-bold text-white text-sm">{agentName}</div>
              <div className="text-xs" style={{ color: accentColor }}>直接對話</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white text-xl w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/5 transition-all"
          >
            ✕
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-3 min-h-0">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <span className="text-4xl mb-2">{emoji}</span>
              <div className="text-gray-400 text-sm">開始和 {agentName} 對話吧</div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className="dm-message max-w-xs rounded-lg px-3 py-2.5 text-sm leading-relaxed"
                style={{
                  marginLeft: msg.from === 'user' ? 'auto' : 0,
                  marginRight: msg.from === 'user' ? 0 : 'auto',
                }}
              >
                <div className={msg.from === 'user' ? 'user-message p-2 rounded' : 'agent-message p-2 rounded'}>
                  <div className={msg.from === 'user' ? 'text-white' : 'text-gray-200'}>
                    {msg.content}
                  </div>
                  {msg.streaming && (
                    <div className="text-xs mt-1" style={{ color: accentColor }}>
                      輸入中...
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="px-3 py-3 border-t" style={{ borderColor: `${accentColor}25` }}>
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && input.trim()) {
                  e.preventDefault()
                  // Handle send
                  setInput('')
                }
              }}
              placeholder="輸入訊息..."
              className="dm-input flex-1 bg-neutral-800/50 text-white text-sm px-3 py-2 rounded-lg border border-neutral-700 outline-none transition-all placeholder:text-gray-500"
            />
            <button
              className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-white transition-all"
              style={{
                background: `linear-gradient(135deg, ${accentColor} 0%, ${accentColor}dd 100%)`,
              }}
              disabled={!input.trim()}
            >
              ↑
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
