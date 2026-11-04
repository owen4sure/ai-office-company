'use client'
import { useState, useEffect } from 'react'
import { TaskState, AgentId, SubTask, UploadedFile, BrainstormProposal } from '@/types'
import FileUploadButton from '@/components/ui/FileUploadButton'

const DRAFT_KEY = 'ai-office-task-draft'

const AGENT_ACCENT: Record<AgentId, string> = {
  manager: '#8b5cf6', coder: '#10b981', qa: '#f59e0b',
  designer: '#ec4899', scribe: '#d1d5db', uxTester: '#06b6d4',
  researcher: '#14b8a6', devops: '#a855f7', writer: '#f97316',
}

interface Props {
  onSubmit: (task: string, files?: UploadedFile[]) => void
  onConfirmPlan: (tasks: SubTask[]) => void
  onClearPlan: () => void
  onAnswerConfirm: (answer: string) => void
  onReset: () => void
  onCancel: () => void
  onDiscussPlan?: () => void
  onReplan?: (task: string) => void
  onFinalize?: () => void
  onRevise?: (feedback: string) => void
  onContinueRemaining?: () => void
  onPause?: () => void
  onResume?: () => void
  pendingPlan: { summary: string; tasks: SubTask[]; confirmQuestion?: string; brainstormProposals?: BrainstormProposal[]; brainstormTopic?: string } | null
  postDiscussionTask?: string | null
  taskState: TaskState | null
  isRunning: boolean
  agentNames: Record<AgentId, string>
  hideHeader?: boolean
}

export default function TaskPanel({
  onSubmit, onConfirmPlan, onClearPlan, onAnswerConfirm, onReset, onCancel, onDiscussPlan, onReplan,
  onFinalize, onRevise, onContinueRemaining, onPause, onResume,
  pendingPlan, postDiscussionTask, taskState, isRunning, agentNames, hideHeader,
}: Props) {
  const [input, setInput] = useState(() =>
    typeof window !== 'undefined' ? (localStorage.getItem(DRAFT_KEY) ?? '') : ''
  )
  const [showOutput, setShowOutput] = useState(false)
  const [confirmAnswer, setConfirmAnswer] = useState('')
  const [attachedFiles, setAttachedFiles] = useState<UploadedFile[]>([])
  const [reviseInput, setReviseInput] = useState('')
  const [brainstormNote, setBrainstormNote] = useState('')

  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, input)
  }, [input])

  const handleSubmit = () => {
    if (!input.trim() || isRunning) return
    onSubmit(input.trim(), attachedFiles.length > 0 ? attachedFiles : undefined)
    setInput('')
    setAttachedFiles([])
    localStorage.removeItem(DRAFT_KEY)
  }

  const handleAnswerConfirm = () => {
    if (!confirmAnswer.trim()) return
    onAnswerConfirm(confirmAnswer.trim())
    setConfirmAnswer('')
  }

  const completedCount = taskState?.completedSteps.length ?? 0
  const totalCount = Math.max(taskState?.plannedSteps.length ?? 0, completedCount)

  return (
    <div className="flex flex-col h-full">
      <style>{`
        .task-header-glow {
          background: linear-gradient(90deg, rgba(139,92,246,0.12) 0%, rgba(59,130,246,0.06) 100%);
          border-bottom: 1px solid rgba(139,92,246,0.15);
        }
        .task-progress-bar {
          background: linear-gradient(90deg, #8b5cf6 0%, #3b82f6 80%, #06b6d4 100%);
          border-radius: 9999px;
          transition: width 0.5s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .task-step-item {
          animation: slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
          position: relative;
          padding-left: 12px;
        }
        .task-step-item::before {
          content: '';
          position: absolute;
          left: 0;
          top: 4px;
          bottom: 4px;
          width: 2px;
          border-radius: 9999px;
        }
        .task-input-glass {
          background: rgba(13, 17, 30, 0.8);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(139,92,246,0.2);
          transition: border-color 0.15s, box-shadow 0.15s;
        }
        .task-input-glass:focus {
          border-color: rgba(139,92,246,0.5);
          box-shadow: 0 0 0 2px rgba(139,92,246,0.1);
          outline: none;
        }
        .task-submit-btn {
          background: linear-gradient(135deg, #7c3aed 0%, #2563eb 100%);
          transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
          box-shadow: 0 2px 8px rgba(124,58,237,0.3);
        }
        .task-submit-btn:hover:not(:disabled) {
          transform: translateY(-2px);
          box-shadow: 0 6px 20px rgba(124,58,237,0.4);
        }
        .task-submit-btn:active:not(:disabled) {
          transform: translateY(0) scale(0.97);
        }
        .task-cancel-btn {
          background: linear-gradient(135deg, #991b1b 0%, #7f1d1d 100%);
          transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .task-cancel-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 4px 16px rgba(239,68,68,0.3);
        }
        .plan-card {
          background: rgba(30,58,138,0.25);
          border: 1px solid rgba(96,165,250,0.2);
          border-radius: 12px;
        }
        .plan-confirm-btn {
          background: linear-gradient(135deg, rgba(37,99,235,0.9) 0%, rgba(67,56,202,0.9) 100%);
          transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .plan-confirm-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 4px 16px rgba(37,99,235,0.4);
        }
      `}</style>

      {!hideHeader && (
        <div className="task-header-glow flex items-center gap-2 px-3 py-2.5 shrink-0">
          <span className="text-yellow-400">📋</span>
          <span className="font-semibold text-white text-sm tracking-tight">任務看板</span>
          {isRunning && (
            <span className="ml-auto flex items-center gap-1.5 text-xs text-cyan-400">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
              運行中
            </span>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">

        {/* Post-discussion replan banner */}
        {postDiscussionTask && !isRunning && (
          <div className="rounded-xl p-3 space-y-2" style={{
            background: 'rgba(88,28,135,0.25)',
            border: '1px solid rgba(168,85,247,0.3)',
          }}>
            <div className="text-xs font-semibold" style={{ color: '#c084fc' }}>討論完成</div>
            <div className="text-xs text-gray-400 leading-relaxed">你已和 Alex 討論過計劃，要根據討論內容重新規劃嗎？</div>
            <button
              onClick={() => onReplan?.(postDiscussionTask)}
              className="w-full text-xs py-2 rounded-lg font-medium transition-all"
              style={{ background: 'rgba(126,34,206,0.7)', color: '#e9d5ff' }}
            >
              根據討論重新規劃
            </button>
          </div>
        )}

        {/* Confirm question UI */}
        {pendingPlan?.confirmQuestion && !isRunning && (
          <div className="rounded-xl p-3 space-y-2" style={{
            background: 'rgba(120,53,15,0.25)',
            border: '1px solid rgba(251,146,60,0.3)',
          }}>
            <div className="text-xs font-semibold text-orange-400">Alex 需要確認</div>
            <div className="text-xs text-gray-300 leading-relaxed">{pendingPlan.confirmQuestion}</div>
            <textarea
              className="task-input-glass w-full text-white text-xs px-2 py-1.5 rounded-lg resize-none placeholder-gray-600"
              placeholder="請回答..."
              rows={2}
              value={confirmAnswer}
              onChange={e => setConfirmAnswer(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && e.metaKey) handleAnswerConfirm() }}
            />
            <div className="flex gap-2">
              <button
                onClick={handleAnswerConfirm}
                disabled={!confirmAnswer.trim()}
                className="flex-1 text-white text-xs py-1.5 rounded-lg transition-colors disabled:opacity-40"
                style={{ background: 'rgba(234,88,12,0.8)' }}
              >
                送出回答
              </button>
              <button
                onClick={onClearPlan}
                className="flex-1 text-gray-300 text-xs py-1.5 rounded-lg transition-colors"
                style={{ background: 'rgba(55,65,81,0.8)' }}
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* Brainstorm proposals */}
        {pendingPlan?.brainstormProposals && pendingPlan.brainstormProposals.length > 0 && !isRunning && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-purple-300 px-1">團隊提案，選一個開始</div>
            {pendingPlan.brainstormProposals.map((p, i) => {
              const gradients = [
                'linear-gradient(135deg, rgba(124,58,237,0.2) 0%, rgba(37,99,235,0.15) 100%)',
                'linear-gradient(135deg, rgba(236,72,153,0.2) 0%, rgba(168,85,247,0.15) 100%)',
                'linear-gradient(135deg, rgba(6,182,212,0.2) 0%, rgba(16,185,129,0.15) 100%)',
              ]
              const borders = [
                'rgba(124,58,237,0.3)',
                'rgba(236,72,153,0.3)',
                'rgba(6,182,212,0.3)',
              ]
              const complexityColor: Record<string, string> = {
                simple: '#34d399', medium: '#fbbf24', complex: '#f87171',
              }
              const complexityLabel: Record<string, string> = {
                simple: '簡單', medium: '中等', complex: '進階',
              }
              return (
                <div key={i} className="rounded-xl p-3 space-y-2 transition-all hover:scale-[1.01]" style={{
                  background: gradients[i % gradients.length],
                  border: `1px solid ${borders[i % borders.length]}`,
                }}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-white">{p.title}</div>
                      <div className="text-xs text-gray-400 italic">{p.pitch}</div>
                    </div>
                    <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full" style={{
                      background: `${complexityColor[p.complexity] ?? '#fbbf24'}20`,
                      color: complexityColor[p.complexity] ?? '#fbbf24',
                      border: `1px solid ${complexityColor[p.complexity] ?? '#fbbf24'}40`,
                    }}>
                      {complexityLabel[p.complexity] ?? p.complexity}
                    </span>
                  </div>
                  <div className="text-xs text-gray-300 leading-relaxed">{p.description}</div>
                  <div className="text-xs text-yellow-300/90 flex items-start gap-1">
                    <span className="shrink-0">✨</span>
                    <span>{p.highlight}</span>
                  </div>
                  {p.agents && p.agents.length > 0 && (
                    <div className="flex gap-1 flex-wrap">
                      {p.agents.map(a => (
                        <span key={a} className="text-[10px] px-1.5 py-0.5 rounded-full" style={{
                          background: `${AGENT_ACCENT[a as AgentId] ?? '#6b7280'}25`,
                          color: AGENT_ACCENT[a as AgentId] ?? '#9ca3af',
                        }}>
                          {agentNames[a as AgentId] ?? a}
                        </span>
                      ))}
                    </div>
                  )}
                  <button
                    onClick={() => {
                      const base = `${p.title}：${p.description}\n亮點：${p.highlight}`
                      const withNote = brainstormNote.trim()
                        ? `${base}\n\n老闆補充的重點：${brainstormNote.trim()}`
                        : base
                      onSubmit(withNote)
                      setBrainstormNote('')
                    }}
                    className="w-full text-xs py-1.5 rounded-lg font-semibold text-white transition-all hover:brightness-110"
                    style={{
                      background: `linear-gradient(135deg, ${borders[i % borders.length].replace('0.3', '0.7')} 0%, ${borders[i % borders.length].replace('0.3', '0.5')} 100%)`,
                    }}
                  >
                    選這個{brainstormNote.trim() ? '（含補充）' : ''}
                  </button>
                </div>
              )
            })}
            {/* Discussion input — add your own thoughts before selecting */}
            <div className="space-y-1.5 pt-1">
              <div className="text-xs text-gray-400 px-1">有想補充的？繼續跟團隊討論：</div>
              <textarea
                value={brainstormNote}
                onChange={(e) => setBrainstormNote(e.target.value)}
                placeholder="例如：我覺得需要加上即時通知功能..."
                className="w-full text-xs rounded-lg p-2 resize-none outline-none transition-colors"
                style={{
                  background: 'rgba(30,30,40,0.8)',
                  border: '1px solid rgba(139,92,246,0.2)',
                  color: '#e5e7eb',
                  minHeight: 48,
                }}
                rows={2}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && brainstormNote.trim()) {
                    e.preventDefault()
                    const topic = pendingPlan.brainstormTopic ?? ''
                    const existingProposals = pendingPlan.brainstormProposals!
                      .map((p, i) => `${i + 1}. ${p.title}：${p.description}`)
                      .join('\n')
                    onSubmit(`繼續腦力激盪，主題：${topic}\n\n目前已有的提案：\n${existingProposals}\n\n老闆補充的想法：${brainstormNote.trim()}\n\n請根據老闆的補充，改良現有提案或提出新提案。保留好的部分，融入老闆的要求。`)
                    setBrainstormNote('')
                  }
                }}
              />
              <div className="flex gap-1.5">
                <button
                  disabled={!brainstormNote.trim()}
                  onClick={() => {
                    const topic = pendingPlan.brainstormTopic ?? ''
                    const existingProposals = pendingPlan.brainstormProposals!
                      .map((p, i) => `${i + 1}. ${p.title}：${p.description}`)
                      .join('\n')
                    onSubmit(`繼續腦力激盪，主題：${topic}\n\n目前已有的提案：\n${existingProposals}\n\n老闆補充的想法：${brainstormNote.trim()}\n\n請根據老闆的補充，改良現有提案或提出新提案。保留好的部分，融入老闆的要求。`)
                    setBrainstormNote('')
                  }}
                  className="flex-1 text-xs py-1.5 rounded-lg font-semibold transition-all disabled:opacity-30"
                  style={{
                    background: brainstormNote.trim()
                      ? 'linear-gradient(135deg, rgba(139,92,246,0.6) 0%, rgba(59,130,246,0.5) 100%)'
                      : 'rgba(55,65,81,0.5)',
                    color: brainstormNote.trim() ? '#fff' : '#9ca3af',
                    border: '1px solid rgba(139,92,246,0.3)',
                  }}
                >
                  繼續討論
                </button>
                <button
                  onClick={() => {
                    const topic = pendingPlan.brainstormTopic ?? '再想想其他點子'
                    onSubmit(`再幫我想想完全不同的點子，主題：${topic}`)
                    setBrainstormNote('')
                  }}
                  className="text-xs py-1.5 px-3 rounded-lg transition-colors text-gray-500 hover:text-gray-300"
                  style={{ background: 'rgba(55,65,81,0.3)', border: '1px solid rgba(107,114,128,0.15)' }}
                >
                  重想
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Plan confirmation (normal tasks) */}
        {pendingPlan && !pendingPlan.confirmQuestion && !pendingPlan.brainstormProposals?.length && !isRunning && (
          <div className="plan-card p-3 space-y-3">
            <div className="text-xs font-semibold text-blue-300">Alex 的計劃，請確認</div>
            <div className="text-xs text-gray-300 leading-relaxed">{pendingPlan.summary}</div>
            <div className="space-y-1.5">
              {pendingPlan.tasks.map((t, i) => {
                const accent = AGENT_ACCENT[t.agent as AgentId]
                return (
                  <div key={i} className="task-step-item text-xs" style={{ color: '#d1d5db' }}>
                    <span style={{
                      display: 'inline-block',
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      background: accent,
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '10px',
                      lineHeight: '18px',
                      textAlign: 'center',
                      marginRight: '6px',
                      flexShrink: 0,
                    }}>{i + 1}</span>
                    <span style={{ color: accent }}>[{agentNames[t.agent as AgentId] ?? t.agent}]</span>
                    {' '}{t.task}
                  </div>
                )
              })}
            </div>
            <div className="space-y-1.5">
              <button
                onClick={() => onConfirmPlan(pendingPlan.tasks)}
                className="plan-confirm-btn w-full text-white text-xs py-2 rounded-lg font-semibold"
              >
                ✓ 確認，開始工作
              </button>
              <div className="flex gap-1.5">
                {onDiscussPlan && (
                  <button
                    onClick={onDiscussPlan}
                    className="flex-1 text-xs py-1.5 rounded-lg border transition-all text-purple-300 hover:text-purple-200"
                    style={{ background: 'rgba(126,34,206,0.2)', borderColor: 'rgba(168,85,247,0.3)' }}
                  >
                    和 Alex 討論
                  </button>
                )}
                <button
                  onClick={onClearPlan}
                  className="flex-1 text-gray-300 text-xs py-1.5 rounded-lg transition-colors"
                  style={{ background: 'rgba(55,65,81,0.7)' }}
                >
                  重新說明
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Progress */}
        {taskState && (
          <div className="rounded-xl p-3 space-y-2.5" style={{
            background: 'rgba(17,24,39,0.6)',
            border: '1px solid rgba(255,255,255,0.06)',
          }}>
            <div className="text-xs text-gray-400 truncate leading-relaxed">
              {taskState.originalTask}
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-500">進度</span>
                <span className="text-gray-300 font-semibold tabular-nums">{completedCount}/{totalCount}</span>
              </div>
              <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(55,65,81,0.8)' }}>
                <div
                  className={`task-progress-bar h-1.5 ${
                    taskState.status === 'error' ? '!bg-red-500' :
                    taskState.status === 'completed' || taskState.status === 'review' ? '!bg-green-500' : ''
                  }`}
                  style={{ width: `${totalCount > 0 ? (completedCount / Math.max(totalCount, 1)) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* Sub-tasks */}
            <div className="space-y-1">
              {taskState.plannedSteps.map((step, i) => {
                const done = i < taskState.completedSteps.length
                const active = i === taskState.currentStepIndex && isRunning
                const name = agentNames[step.agent] ?? step.agent
                const accent = AGENT_ACCENT[step.agent as AgentId] ?? '#6b7280'
                return (
                  <div
                    key={i}
                    className="task-step-item flex items-start gap-2 text-xs p-1.5 rounded-lg"
                    style={{
                      background: active ? `${accent}12` : done ? `${accent}08` : 'transparent',
                      border: active ? `1px solid ${accent}30` : '1px solid transparent',
                    }}
                  >
                    <div
                      className="shrink-0 w-4 h-4 rounded flex items-center justify-center font-bold text-white"
                      style={{ background: done || active ? accent : 'rgba(75,85,99,0.5)', fontSize: '9px' }}
                    >
                      {done ? '✓' : active ? '⟳' : String(i + 1)}
                    </div>
                    <span className="flex-1 truncate" style={{
                      color: done ? accent : active ? '#e5e7eb' : '#6b7280'
                    }}>
                      [{name}] {step.task}
                    </span>
                  </div>
                )
              })}
            </div>

            {/* Review */}
            {taskState.status === 'review' && (
              <div className="space-y-1.5">
                <button
                  onClick={() => setShowOutput(!showOutput)}
                  className="w-full text-xs py-1 rounded border transition-colors text-blue-400 hover:text-blue-300"
                  style={{ borderColor: 'rgba(59,130,246,0.3)', background: 'rgba(59,130,246,0.05)' }}
                >
                  {showOutput ? '▲ 收起成果' : '▼ 查看成果'}
                </button>
                {taskState.projectDir && (
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => fetch(`/api/open-dir?path=${encodeURIComponent(taskState.projectDir!)}`)}
                      className="flex-1 text-xs py-1 rounded border transition-colors text-blue-300"
                      style={{ background: 'rgba(37,99,235,0.15)', borderColor: 'rgba(59,130,246,0.3)' }}
                    >
                      Finder
                    </button>
                    <button
                      onClick={() => navigator.clipboard.writeText(taskState.projectDir!)}
                      className="flex-1 text-xs py-1 rounded border transition-colors text-gray-300"
                      style={{ background: 'rgba(55,65,81,0.5)', borderColor: 'rgba(107,114,128,0.3)' }}
                    >
                      複製路徑
                    </button>
                  </div>
                )}
                {/* Continue remaining agents if task is partial */}
                {(() => {
                  // Don't show "continue" button if backend already confirmed completion
                  if (taskState.latestSummary) return null
                  const completedAgentIds = new Set(taskState.completedSteps.map(s => s.agentId))
                  const missing = taskState.plannedSteps.filter(s => !completedAgentIds.has(s.agent as AgentId))
                  if (missing.length === 0 || !onContinueRemaining) return null
                  return (
                    <button
                      onClick={onContinueRemaining}
                      className="w-full text-white text-xs py-2 rounded-lg font-semibold transition-all hover:brightness-110"
                      style={{
                        background: 'linear-gradient(135deg, rgba(59,130,246,0.8) 0%, rgba(99,102,241,0.7) 100%)',
                        border: '1px solid rgba(99,102,241,0.4)',
                      }}
                    >
                      ▶ 繼續跑剩下 {missing.length} 個任務（{missing.map(m => agentNames[m.agent as AgentId] ?? m.agent).join('、')}）
                    </button>
                  )
                })()}

                <div className="rounded-lg p-2.5 space-y-2" style={{
                  background: 'rgba(78,43,0,0.3)',
                  border: '1px solid rgba(251,191,36,0.25)',
                }}>
                  <div className="text-xs text-amber-400 font-semibold">驗收成果</div>
                  <div className="text-xs text-gray-400">還需要修改嗎？輸入意見或確認完成。</div>
                  <textarea
                    className="task-input-glass w-full text-white text-xs px-2 py-1.5 rounded-lg resize-none placeholder-gray-600"
                    placeholder="例：標題改大一點、加上 dark mode..."
                    rows={2}
                    value={reviseInput}
                    onChange={e => setReviseInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && e.metaKey && reviseInput.trim()) {
                        onRevise?.(reviseInput.trim())
                        setReviseInput('')
                      }
                    }}
                  />
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => {
                        if (reviseInput.trim()) { onRevise?.(reviseInput.trim()); setReviseInput('') }
                      }}
                      disabled={!reviseInput.trim()}
                      className="flex-1 text-white text-xs py-1.5 rounded-lg transition-colors disabled:opacity-40"
                      style={{ background: 'rgba(180,83,9,0.8)' }}
                    >
                      繼續修改
                    </button>
                    <button
                      onClick={onFinalize}
                      className="flex-1 text-white text-xs py-1.5 rounded-lg font-medium transition-colors"
                      style={{ background: 'rgba(21,128,61,0.8)' }}
                    >
                      ✓ 確認完成
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Completed */}
            {taskState.status === 'completed' && (
              <div className="space-y-1.5">
                <button
                  onClick={() => setShowOutput(!showOutput)}
                  className="w-full text-xs py-1 rounded border transition-colors text-blue-400 hover:text-blue-300"
                  style={{ borderColor: 'rgba(59,130,246,0.3)', background: 'rgba(59,130,246,0.05)' }}
                >
                  {showOutput ? '▲ 收起成果' : '▼ 查看成果'}
                </button>
                {taskState.projectDir && (
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => fetch(`/api/open-dir?path=${encodeURIComponent(taskState.projectDir!)}`)}
                      className="flex-1 text-xs py-1 rounded border transition-colors text-blue-300"
                      style={{ background: 'rgba(37,99,235,0.15)', borderColor: 'rgba(59,130,246,0.3)' }}
                    >
                      Finder
                    </button>
                    <button
                      onClick={() => navigator.clipboard.writeText(taskState.projectDir!)}
                      className="flex-1 text-xs py-1 rounded border transition-colors text-gray-300"
                      style={{ background: 'rgba(55,65,81,0.5)', borderColor: 'rgba(107,114,128,0.3)' }}
                    >
                      複製路徑
                    </button>
                  </div>
                )}
                <button
                  onClick={onReset}
                  className="w-full text-xs py-1.5 rounded border transition-colors text-green-400 hover:text-green-300"
                  style={{ background: 'rgba(6,78,59,0.2)', borderColor: 'rgba(52,211,153,0.25)' }}
                >
                  ➕ 開始新任務
                </button>
              </div>
            )}

            {/* Error */}
            {taskState.status === 'error' && (
              <div className="flex gap-1.5">
                <button
                  onClick={() => onSubmit(taskState.originalTask)}
                  className="flex-1 text-xs py-1.5 rounded border transition-colors text-yellow-400"
                  style={{ background: 'rgba(78,52,0,0.3)', borderColor: 'rgba(251,191,36,0.3)' }}
                >
                  重試
                </button>
                <button
                  onClick={onReset}
                  className="flex-1 text-xs py-1.5 rounded border transition-colors text-gray-300"
                  style={{ background: 'rgba(55,65,81,0.5)', borderColor: 'rgba(107,114,128,0.3)' }}
                >
                  清除
                </button>
              </div>
            )}
          </div>
        )}

        {/* Output panel */}
        {showOutput && (taskState?.status === 'completed' || taskState?.status === 'review') && (
          <div className="rounded-xl p-3 space-y-3" style={{
            background: 'rgba(9,14,28,0.9)',
            border: '1px solid rgba(255,255,255,0.07)',
          }}>
            <div className="text-xs text-gray-400 font-semibold">任務成果</div>
            {taskState!.completedSteps.length === 0 && (
              <div className="text-xs text-gray-600 text-center py-2">（成果載入中...）</div>
            )}
            {taskState!.completedSteps.map((step, i) => {
              const name = agentNames[step.agentId] ?? step.agentId
              const accent = AGENT_ACCENT[step.agentId as AgentId] ?? '#6b7280'
              return (
                <div key={i} className="space-y-1">
                  <div className="text-xs font-semibold" style={{ color: accent }}>{name} 的輸出</div>
                  <div className="text-xs text-gray-300 rounded-lg p-2 max-h-32 overflow-y-auto whitespace-pre-wrap break-words"
                    style={{ background: 'rgba(31,41,55,0.6)' }}>
                    {step.output}
                  </div>
                </div>
              )
            })}
            {taskState!.projectDir && (
              <div className="text-xs text-gray-600 break-all rounded-lg p-1.5 font-mono"
                style={{ background: 'rgba(0,0,0,0.4)' }}>
                {taskState!.projectDir}
              </div>
            )}
            {taskState!.completedSteps.length > 0 && (
              <button
                onClick={() => {
                  const content = taskState!.completedSteps
                    .map(s => `## ${agentNames[s.agentId] ?? s.agentId}\n\n${s.output}`)
                    .join('\n\n---\n\n')
                  const blob = new Blob([content], { type: 'text/markdown' })
                  const url = URL.createObjectURL(blob)
                  const a = document.createElement('a')
                  a.href = url
                  a.download = `ai-office-output-${taskState!.taskId.slice(0, 8)}.md`
                  a.click()
                  URL.revokeObjectURL(url)
                }}
                className="w-full text-xs py-1.5 rounded border transition-colors text-green-400 hover:text-green-300"
                style={{ background: 'rgba(6,78,59,0.2)', borderColor: 'rgba(52,211,153,0.25)' }}
              >
                ⬇ 下載成果 (.md)
              </button>
            )}
          </div>
        )}

        {/* Latest summary */}
        {taskState?.latestSummary && (
          <div className="rounded-lg p-2.5 space-y-1" style={{
            background: 'rgba(31,41,55,0.4)',
            border: '1px solid rgba(255,255,255,0.05)',
          }}>
            <div className="text-xs text-yellow-400 font-medium">Memo 的摘要</div>
            <div className="text-xs text-gray-400 leading-relaxed">{taskState.latestSummary}</div>
          </div>
        )}
      </div>

      {/* Task input */}
      <div className="p-3 border-t shrink-0" style={{ borderColor: 'rgba(139,92,246,0.15)' }}>
        <div className="space-y-2">
          <div className="flex items-start gap-1.5">
            <div className="pt-1.5">
              <FileUploadButton
                files={attachedFiles}
                onFilesChange={setAttachedFiles}
                disabled={isRunning}
              />
            </div>
            <textarea
              className="task-input-glass flex-1 text-white text-sm px-3 py-2 rounded-lg resize-none placeholder-gray-600"
              placeholder="輸入任務或跟 Alex 說話..."
              rows={2}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && e.metaKey) handleSubmit()
              }}
              disabled={isRunning}
            />
          </div>
          {isRunning ? (
            <div className="flex gap-1.5">
              <button
                onClick={onPause}
                className="flex-1 text-white py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all hover:brightness-110"
                style={{ background: 'linear-gradient(135deg, rgba(234,179,8,0.7) 0%, rgba(202,138,4,0.7) 100%)' }}
              >
                <span>⏸</span> 暫停
              </button>
              <button
                onClick={onCancel}
                className="text-gray-400 hover:text-red-400 py-2 px-3 rounded-lg text-sm transition-colors"
                style={{ background: 'rgba(55,65,81,0.5)' }}
              >
                ⏹
              </button>
            </div>
          ) : taskState?.status === 'paused' ? (
            <div className="space-y-1.5">
              <div className="text-xs text-amber-400 text-center py-1">💤 任務已暫停</div>
              <button
                onClick={onResume}
                className="w-full text-white py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all hover:brightness-110"
                style={{ background: 'linear-gradient(135deg, rgba(34,197,94,0.8) 0%, rgba(22,163,74,0.8) 100%)' }}
              >
                <span>▶</span> 繼續執行
              </button>
              <button
                onClick={onCancel}
                className="w-full text-gray-400 hover:text-gray-300 py-1.5 rounded-lg text-xs transition-colors"
                style={{ background: 'rgba(55,65,81,0.3)' }}
              >
                放棄任務
              </button>
            </div>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={!input.trim()}
              className="task-submit-btn w-full disabled:opacity-40 text-white py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-2"
            >
              <span>▶</span> 提交任務
              <span className="text-xs opacity-60">(⌘+Enter)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
