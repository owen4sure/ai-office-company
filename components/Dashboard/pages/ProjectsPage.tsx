'use client'

import { useState } from 'react'
import { Eye, FolderKanban, Pause, Play, Plus, X } from 'lucide-react'
import { engineApi, type ProjectView } from '../api'
import { DropZone } from '../DropZone'
import { projectStatus } from '../statusMeta'
import { fmtMoney } from '../time'
import { Card, EmptyState, StatusPill, hoverCls, primaryBtn } from '../ui'

export function ProjectsPage({
  projects,
  onChanged,
  onOpenProject,
  onNewProject,
}: {
  projects: ProjectView[]
  onChanged: () => void
  onOpenProject: (id: string) => void
  onNewProject: () => void
}) {
  // Optimistic status while a control request is in flight.
  const [pendingStatus, setPendingStatus] = useState<Record<string, string>>({})

  const control = async (id: string, action: 'pause' | 'resume' | 'cancel') => {
    if (action === 'cancel' && !confirm('確定取消這個專案?')) return
    const optimistic = action === 'pause' ? 'blocked' : action === 'resume' ? 'active' : 'cancelled'
    setPendingStatus((prev) => ({ ...prev, [id]: optimistic }))
    await engineApi.controlProject(id, action).catch(() => null)
    setPendingStatus((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    onChanged()
  }

  if (projects.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<FolderKanban size={18} />}
          title="公司還沒有專案"
          hint="交辦一個目標,PM 沛沛會寫 PRD、拆里程碑;也可以把檔案直接拖到專案卡上給團隊。"
          action={
            <button onClick={onNewProject} className={primaryBtn}>
              <Plus size={13} strokeWidth={2.5} /> 交辦第一個專案
            </button>
          }
        />
      </Card>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {projects.map((project) => {
        const status = pendingStatus[project.id] ?? project.status
        const meta = projectStatus(status)
        const progress =
          project.total_milestones > 0
            ? Math.round((project.done_milestones / project.total_milestones) * 100)
            : 0
        const running = !['done', 'cancelled'].includes(status)
        return (
          <DropZone key={project.id} scope="project" id={project.id} onUploaded={onChanged}>
            <div className={`group flex h-full flex-col rounded-lg border border-white/[0.07] bg-[#111114] p-4 ${hoverCls}`}>
              <div className="flex items-start justify-between gap-3">
                <button onClick={() => onOpenProject(project.id)} className="min-w-0 text-left">
                  <div className="truncate text-[13px] font-semibold text-zinc-100 transition-colors group-hover:text-white">
                    {project.name}
                  </div>
                  <div className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-600">
                    {project.goal}
                  </div>
                </button>
                <StatusPill meta={meta} />
              </div>

              <div className="mt-3 flex items-center gap-2 text-[10px] text-zinc-600">
                <span className="rounded border border-white/[0.08] px-1.5 py-0.5">{project.pipeline}</span>
                <span className="rounded border border-white/[0.08] px-1.5 py-0.5">P{project.priority}</span>
                <span className="rounded border border-white/[0.08] px-1.5 py-0.5">{project.trust_level}</span>
                <span className="tnum ml-auto text-zinc-500">{fmtMoney(project.total_cost_usd)}</span>
              </div>

              <div className="mt-3">
                <div className="h-1 overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-[#7c86ff] transition-all duration-500"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-zinc-600">
                  <span className="truncate">
                    里程碑 <span className="tnum">{project.done_milestones}/{project.total_milestones}</span>
                    {project.active_milestone ? ` · ${project.active_milestone}` : ''}
                  </span>
                  <span className="tnum">{progress}%</span>
                </div>
              </div>

              <div className="mt-3 flex gap-1.5 border-t border-white/[0.05] pt-3">
                <CardBtn onClick={() => onOpenProject(project.id)}>
                  <Eye size={11} /> 細節
                </CardBtn>
                {running &&
                  (status === 'blocked' ? (
                    <CardBtn onClick={() => control(project.id, 'resume')}>
                      <Play size={11} /> 恢復
                    </CardBtn>
                  ) : (
                    <CardBtn onClick={() => control(project.id, 'pause')}>
                      <Pause size={11} /> 暫停
                    </CardBtn>
                  ))}
                {running && (
                  <CardBtn danger onClick={() => control(project.id, 'cancel')}>
                    <X size={11} /> 取消
                  </CardBtn>
                )}
              </div>
            </div>
          </DropZone>
        )
      })}
    </div>
  )
}

function CardBtn({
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
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] transition-colors duration-150 active:scale-[0.97] ${
        danger
          ? 'border-red-400/15 text-red-400/70 hover:border-red-400/40 hover:bg-red-500/10 hover:text-red-300'
          : 'border-white/[0.08] text-zinc-500 hover:border-white/[0.16] hover:bg-white/[0.04] hover:text-zinc-300'
      }`}
    >
      {children}
    </button>
  )
}
