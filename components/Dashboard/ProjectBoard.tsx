'use client'

import { useState } from 'react'
import { engineApi, type ProjectView } from './api'
import { NewProjectModal } from './NewProjectModal'
import { ProjectDetail } from './ProjectDetail'
import { DropZone } from './DropZone'

const STATUS_BADGE: Record<string, { text: string; cls: string }> = {
  planning: { text: '沛沛規劃中…', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  awaiting_plan_approval: { text: '計畫待簽核', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  active: { text: '進行中', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  awaiting_approval: { text: '里程碑待驗收', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  blocked: { text: '已暫停', cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30' },
  done: { text: '完工 ✅', cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
}

export function ProjectBoard({
  projects,
  onChanged,
}: {
  projects: ProjectView[]
  onChanged: () => void
}) {
  const [showNew, setShowNew] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)

  const control = async (id: string, action: 'pause' | 'resume' | 'cancel') => {
    if (action === 'cancel' && !confirm('確定取消這個專案?')) return
    await engineApi.controlProject(id, action).catch(() => null)
    onChanged()
  }

  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-300">專案看板</h2>
        <button
          onClick={() => setShowNew(true)}
          className="rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg shadow-violet-900/40 transition hover:brightness-110"
        >
          ＋ 交辦新專案
        </button>
      </div>

      {projects.length === 0 && (
        <p className="py-8 text-center text-sm text-gray-600">
          還沒有專案。按「交辦新專案」,丟一個目標給公司。
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {projects.map((project) => {
          const badge = STATUS_BADGE[project.status] ?? {
            text: project.status,
            cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30',
          }
          const progress =
            project.total_milestones > 0
              ? Math.round((project.done_milestones / project.total_milestones) * 100)
              : 0
          const running = !['done', 'cancelled'].includes(project.status)
          return (
            <DropZone key={project.id} scope="project" id={project.id} onUploaded={onChanged}>
            <div
              className="rounded-lg border border-white/8 bg-white/[0.02] p-3 transition hover:border-violet-500/30"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  onClick={() => setDetailId(project.id)}
                  className="min-w-0 text-left"
                  title={project.goal}
                >
                  <div className="truncate text-sm font-medium text-gray-100 hover:text-violet-300">
                    {project.name}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[10px] text-gray-500">
                    <span>{project.pipeline}</span>
                    <span>P{project.priority}</span>
                    <span className="rounded border border-white/10 px-1">{project.trust_level}</span>
                    {project.total_cost_usd > 0 && <span>💰 ${project.total_cost_usd.toFixed(2)}</span>}
                  </div>
                </button>
                <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] ${badge.cls}`}>
                  {badge.text}
                </span>
              </div>

              <div className="mt-2">
                <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-blue-500 transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-gray-500">
                  <span>
                    里程碑 {project.done_milestones}/{project.total_milestones}
                    {project.active_milestone ? ` · 現在:${project.active_milestone}` : ''}
                  </span>
                  <span>{progress}%</span>
                </div>
              </div>

              {running && (
                <div className="mt-2 flex gap-1.5">
                  {project.status === 'active' ? (
                    <MiniBtn onClick={() => control(project.id, 'pause')}>⏸ 暫停</MiniBtn>
                  ) : (
                    <MiniBtn onClick={() => control(project.id, 'resume')}>▶️ 恢復</MiniBtn>
                  )}
                  <MiniBtn onClick={() => setDetailId(project.id)}>🔎 細節</MiniBtn>
                  <MiniBtn onClick={() => control(project.id, 'cancel')} danger>
                    ✕ 取消
                  </MiniBtn>
                </div>
              )}
            </div>
            </DropZone>
          )
        })}
      </div>

      {showNew && <NewProjectModal onClose={() => setShowNew(false)} onCreated={onChanged} />}
      {detailId && <ProjectDetail projectId={detailId} onClose={() => setDetailId(null)} />}
    </section>
  )
}

function MiniBtn({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-md border px-2 py-1 text-[10px] transition ${
        danger
          ? 'border-red-500/20 text-red-400/80 hover:border-red-500/50 hover:bg-red-500/10'
          : 'border-white/10 text-gray-400 hover:border-violet-500/40 hover:bg-violet-500/10'
      }`}
    >
      {children}
    </button>
  )
}
