'use client'
import { useState, useEffect } from 'react'
import { TaskState, AgentId, SubTask } from '@/types'

const AGENT_ACCENT: Record<AgentId, string> = {
  manager: '#8b5cf6', coder: '#10b981', qa: '#f59e0b',
  designer: '#ec4899', scribe: '#d1d5db', uxTester: '#06b6d4',
  researcher: '#14b8a6', devops: '#a855f7', writer: '#f97316',
}

interface Props {
  onSubmit: (task: string) => void
  taskState: TaskState | null
  isRunning: boolean
  agentNames: Record<AgentId, string>
}

export default function TaskPanel({
  onSubmit,
  taskState,
  isRunning,
  agentNames,
}: Props) {
  const [input, setInput] = useState('')

  const handleSubmit = () => {
    if (!input.trim() || isRunning) return
    onSubmit(input.trim())
    setInput('')
  }

  const completedCount = taskState?.completedSteps.length ?? 0
  const totalCount = Math.max(taskState?.plannedSteps.length ?? 0, completedCount)

  return (
    <div className="flex flex-col h-full">
      <style>{`
        @keyframes slideIn {
          from {
            opacity: 0;
            transform: translateX(20px);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }

        @keyframes progressGlow {
          0%, 100% { box-shadow: 0 0 0 0 rgba(139, 92, 246, 0.4); }
          50% { box-shadow: 0 0 0 8px rgba(139, 92, 246, 0); }
        }

        .task-panel-header {
          background: linear-gradient(90deg, rgba(139, 92, 246, 0.1) 0%, rgba(59, 130, 246, 0.05) 100%);
          border-bottom: 1px solid rgba(139, 92, 246, 0.15);
        }

        .progress-bar {
          background: linear-gradient(90deg, #8b5cf6 0%, #3b82f6 100%);
          border-radius: 9999px;
          height: 6px;
          transition: width 0.4s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .step-item {
          animation: slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
          position: relative;
        }

        .step-item::before {
          content: '';
          position: absolute;
          left: 0;
          top: 0;
          bottom: 0;
          width: 3px;
          background: linear-gradient(180deg, rgba(139, 92, 246, 0.8) 0%, rgba(139, 92, 246, 0) 100%);
          border-radius: 9999px;
        }

        .input-glass {
          background: rgba(17, 24, 39, 0.8);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(139, 92, 246, 0.2);
        }

        .input-glass:focus {
          border-color: rgba(139, 92, 246, 0.5);
          box-shadow: 0 0 0 2px rgba(139, 92, 246, 0.1);
        }

        .submit-btn:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(139, 92, 246, 0.3);
        }

        .submit-btn:active {
          transform: translateY(0) scale(0.95);
        }
      `}</style>

      {/* Header */}
      <div className="task-panel-header px-4 py-3 shrink-0 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">📋</span>
          <span className="font-semibold text-white text-sm">任務看板</span>
        </div>
        {isRunning && (
          <div className="flex items-center gap-1.5 text-xs text-cyan-400">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            運行中
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {/* Progress bar */}
        {taskState && totalCount > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-400">進度</span>
              <span className="text-gray-300 font-semibold">
                {completedCount} / {totalCount}
              </span>
            </div>
            <div className="w-full h-2 bg-neutral-800 rounded-full overflow-hidden">
              <div
                className="progress-bar"
                style={{ width: `${(completedCount / totalCount) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Planned steps */}
        {taskState?.plannedSteps && taskState.plannedSteps.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
              計劃
            </div>
            <div className="space-y-1.5">
              {taskState.plannedSteps.map((step, idx) => {
                const isCompleted = idx < completedCount
                const accent = AGENT_ACCENT[step.agent as AgentId]
                return (
                  <div
                    key={idx}
                    className="step-item pl-4 pr-3 py-2.5 rounded-lg text-xs transition-all"
                    style={{
                      background: isCompleted
                        ? `${accent}15`
                        : 'rgba(31, 41, 55, 0.6)',
                      border: `1px solid ${accent}30`,
                    }}
                  >
                    <div className="flex items-start gap-2">
                      <div
                        className="w-5 h-5 rounded flex items-center justify-center shrink-0 text-white font-bold text-xs mt-0.5"
                        style={{ background: accent }}
                      >
                        {isCompleted ? '✓' : idx + 1}
                      </div>
                      <div>
                        <div className="font-semibold text-gray-200">
                          {agentNames[step.agent as AgentId] ?? step.agent}
                        </div>
                        <div className="text-gray-400 text-xs line-clamp-2 mt-0.5">
                          {step.task}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Input area (visible when not running) */}
        {!isRunning && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
              新任務
            </div>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="描述你要做的事..."
              rows={3}
              className="input-glass w-full text-white text-sm px-3 py-2.5 rounded-lg outline-none transition-all placeholder:text-gray-500 resize-none"
            />
            <button
              onClick={handleSubmit}
              disabled={!input.trim()}
              className="submit-btn w-full bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 disabled:opacity-40 text-white font-semibold py-2.5 rounded-lg text-sm transition-all"
            >
              ▶ 提交任務
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
