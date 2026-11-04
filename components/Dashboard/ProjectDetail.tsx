'use client'

import { useEffect, useState } from 'react'
import { engineApi } from './api'
import { roleName } from './eventText'

type Detail = Awaited<ReturnType<typeof engineApi.projectDetail>>

const TASK_ICON: Record<string, string> = {
  draft: '·',
  planned: '·',
  queued: '⏳',
  running: '⚙️',
  review: '🔍',
  rejected: '↩️',
  failed: '⚠️',
  done: '✅',
  dead_letter: '🚨',
  blocked: '⏸',
  cancelled: '✕',
}

export function ProjectDetail({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null)

  useEffect(() => {
    let alive = true
    const load = () => {
      engineApi
        .projectDetail(projectId)
        .then((d) => alive && setDetail(d))
        .catch(() => null)
    }
    load()
    const timer = setInterval(load, 3000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [projectId])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-[#12121f] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {!detail ? (
          <p className="py-8 text-center text-sm text-gray-500">載入中…</p>
        ) : (
          <>
            <div className="mb-1 flex items-start justify-between">
              <h3 className="text-base font-semibold text-gray-100">{detail.project.name}</h3>
              <button onClick={onClose} className="text-gray-500 hover:text-gray-200">✕</button>
            </div>
            <p className="mb-4 text-xs text-gray-500">{detail.project.goal}</p>

            {detail.project.prd && (
              <details className="mb-4 rounded-lg border border-white/10 bg-white/[0.02] p-3">
                <summary className="cursor-pointer text-xs font-medium text-gray-300">📄 PRD(沛沛寫的)</summary>
                <pre className="mt-2 whitespace-pre-wrap text-[11px] leading-relaxed text-gray-400">
                  {detail.project.prd}
                </pre>
              </details>
            )}

            <div className="space-y-3">
              {detail.milestones.map((milestone) => (
                <div key={milestone.id} className="rounded-lg border border-white/8 bg-white/[0.02] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-medium text-gray-200">
                      {milestone.status === 'done' ? '🏁' : milestone.status === 'active' ? '🔥' : '⬜'}{' '}
                      {milestone.title}
                    </span>
                    <span className="text-[10px] text-gray-500">{milestone.status}</span>
                  </div>
                  <ul className="space-y-1">
                    {detail.tasks
                      .filter((t) => t.milestone_id === milestone.id)
                      .map((task) => (
                        <li key={task.id} className="flex items-center gap-2 text-xs text-gray-400">
                          <span className="w-5 text-center">{TASK_ICON[task.status] ?? '·'}</span>
                          <span className="flex-1 truncate">{task.title}</span>
                          <span className="text-[10px] text-gray-600">{roleName(task.assignee_role)}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
