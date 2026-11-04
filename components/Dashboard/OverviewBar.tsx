'use client'

import type { Overview } from './api'

const card =
  'rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 backdrop-blur-sm shadow-[0_4px_24px_rgba(0,0,0,0.25)]'

export function OverviewBar({ overview }: { overview: Overview | null }) {
  const running = overview?.tasksByStatus.running ?? 0
  const queued = overview?.tasksByStatus.queued ?? 0
  const dead = overview?.tasksByStatus.dead_letter ?? 0
  const activeProjects =
    overview?.projects.filter((p) => !['done', 'cancelled'].includes(p.status)).length ?? 0

  const stats: Array<{ label: string; value: string; accent?: string }> = [
    { label: '進行中專案', value: String(activeProjects) },
    { label: '執行中 / 排隊', value: `${running} / ${queued}` },
    { label: '今日完成任務', value: String(overview?.todayDoneTasks ?? 0) },
    { label: '今日花費', value: `$${(overview?.todayCostUsd ?? 0).toFixed(3)}` },
    {
      label: '🔔 待我決策',
      value: String(overview?.pendingDecisions ?? 0),
      accent: (overview?.pendingDecisions ?? 0) > 0 ? 'text-amber-300' : undefined,
    },
    {
      label: '卡死待處置',
      value: String(dead),
      accent: dead > 0 ? 'text-red-400' : undefined,
    },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {stats.map((stat) => (
        <div key={stat.label} className={card}>
          <div className="text-[11px] text-gray-500">{stat.label}</div>
          <div className={`text-lg font-semibold ${stat.accent ?? 'text-gray-100'}`}>{stat.value}</div>
        </div>
      ))}
    </div>
  )
}
