'use client'
import { useState } from 'react'
import { ProjectSpec, MilestoneStatus } from '@/types'

interface RoadmapProps {
  project: ProjectSpec
  isRunning: boolean
  onApprove: () => void
  onDismiss: () => void
}

const STATUS_META: Record<MilestoneStatus, { icon: string; label: string; color: string }> = {
  pending:   { icon: '⏳', label: '待辦', color: '#6b7280' },
  building:  { icon: '🔨', label: '進行中', color: '#3b82f6' },
  verifying: { icon: '🔍', label: '驗證中', color: '#8b5cf6' },
  done:      { icon: '✅', label: '完成', color: '#10b981' },
  blocked:   { icon: '⛔', label: '卡住', color: '#ef4444' },
}

export default function Roadmap({ project, isRunning, onApprove, onDismiss }: RoadmapProps) {
  const [showDetails, setShowDetails] = useState(false)
  const total = project.milestones.length
  const done = project.milestones.filter(m => m.status === 'done').length
  const pct = total > 0 ? Math.round((done / total) * 100) : 0
  const awaitingApproval = project.status === 'planning'

  return (
    <div
      className="rounded-xl overflow-hidden flex flex-col"
      style={{
        background: 'rgba(13,18,33,0.96)',
        border: '1px solid rgba(139,92,246,0.3)',
        boxShadow: '0 8px 40px rgba(0,0,0,0.5), 0 0 0 1px rgba(139,92,246,0.08)',
        maxHeight: '80vh',
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg">📐</span>
          <div className="min-w-0">
            <div className="text-white font-semibold text-sm truncate">{project.productName}</div>
            <div className="text-xs text-gray-400">專案藍圖 · {total} 個里程碑</div>
          </div>
        </div>
        <button
          onClick={onDismiss}
          className="text-gray-500 hover:text-white text-lg leading-none px-1 shrink-0"
          aria-label="關閉藍圖"
        >
          ✕
        </button>
      </div>

      {/* Progress bar */}
      <div className="px-4 py-3 shrink-0">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="text-gray-400">進度</span>
          <span className="text-gray-300 font-medium">{done}/{total}（{pct}%）</span>
        </div>
        <div className="h-2 rounded-full bg-white/5 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${pct}%`, background: 'linear-gradient(90deg, #8b5cf6, #3b82f6)' }}
          />
        </div>
      </div>

      {/* Milestone list */}
      <div className="flex-1 overflow-y-auto px-4 pb-2 space-y-1.5">
        {project.milestones.map((m, i) => {
          const meta = STATUS_META[m.status]
          return (
            <div
              key={m.id}
              className="flex items-start gap-2.5 px-3 py-2 rounded-lg"
              style={{
                background: m.status === 'building' ? 'rgba(59,130,246,0.1)' : 'rgba(255,255,255,0.02)',
                border: `1px solid ${m.status === 'building' ? 'rgba(59,130,246,0.3)' : 'rgba(255,255,255,0.05)'}`,
              }}
            >
              <span className="text-sm mt-0.5 shrink-0">{meta.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 shrink-0">{i + 1}.</span>
                  <span className="text-sm text-gray-100 font-medium truncate">{m.title}</span>
                </div>
                {m.status === 'blocked' && m.blockedReason && (
                  <div className="text-xs text-red-400 mt-1">⛔ {m.blockedReason}</div>
                )}
                {showDetails && (
                  <div className="text-xs text-gray-400 mt-1 leading-relaxed">{m.description}</div>
                )}
              </div>
              <span
                className="text-[10px] px-1.5 py-0.5 rounded shrink-0 font-medium"
                style={{ background: `${meta.color}22`, color: meta.color }}
              >
                {meta.label}
              </span>
            </div>
          )
        })}
      </div>

      {/* PRD / architecture detail toggle */}
      <button
        onClick={() => setShowDetails(v => !v)}
        className="text-xs text-gray-500 hover:text-gray-300 px-4 py-2 text-left shrink-0 border-t border-white/5"
      >
        {showDetails ? '▾ 收起細節' : '▸ 展開里程碑細節 / PRD'}
      </button>
      {showDetails && (
        <div className="px-4 pb-3 shrink-0 max-h-40 overflow-y-auto text-xs text-gray-400 leading-relaxed whitespace-pre-wrap border-t border-white/5 pt-2">
          <div className="text-gray-300 font-medium mb-1">📋 PRD</div>
          {project.prd}
          <div className="text-gray-300 font-medium mt-3 mb-1">🏗 技術架構</div>
          {project.architecture}
        </div>
      )}

      {/* Action bar */}
      {awaitingApproval && (
        <div className="flex items-center gap-2 px-4 py-3 border-t border-white/10 shrink-0">
          <button
            onClick={onApprove}
            disabled={isRunning}
            className="flex-1 py-2 rounded-lg text-sm font-semibold text-white transition-opacity disabled:opacity-50"
            style={{ background: 'linear-gradient(90deg, #8b5cf6, #3b82f6)' }}
          >
            ✅ 確認藍圖，開工
          </button>
          <button
            onClick={onDismiss}
            disabled={isRunning}
            className="px-4 py-2 rounded-lg text-sm text-gray-300 bg-white/5 hover:bg-white/10 disabled:opacity-50"
          >
            取消
          </button>
        </div>
      )}
      {!awaitingApproval && project.status === 'building' && (
        <div className="px-4 py-2.5 border-t border-white/10 shrink-0 text-xs text-blue-300 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
          團隊施工中…逐個里程碑疊加
        </div>
      )}
      {project.status === 'completed' && (
        <div className="px-4 py-2.5 border-t border-white/10 shrink-0 text-xs text-green-300">
          🎉 全部里程碑完成！📁 {project.projectDir}
        </div>
      )}
      {project.status === 'error' && (
        <div className="px-4 py-2.5 border-t border-white/10 shrink-0 text-xs text-red-300">
          ⚠️ 專案卡在某個里程碑，給點指引後可在聊天室要求繼續。
        </div>
      )}
    </div>
  )
}
