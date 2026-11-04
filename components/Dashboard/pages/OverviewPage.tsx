'use client'

import { ArrowRight, FolderKanban, Plus } from 'lucide-react'
import type { DecisionView, OfficeEvent, Overview, Stats } from '../api'
import { ActivityFeed } from '../ActivityFeed'
import { DecisionInbox } from '../DecisionInbox'
import { SparkBars } from '../Sparkline'
import { projectStatus } from '../statusMeta'
import { fmtMoney } from '../time'
import { Card, CardHeader, EmptyState, StatusPill, ghostBtn, hoverCls, primaryBtn } from '../ui'

export function OverviewPage({
  overview,
  stats,
  decisions,
  feed,
  onResolved,
  onOpenProject,
  onNewProject,
  onGoTasks,
}: {
  overview: Overview | null
  stats: Stats | null
  decisions: DecisionView[]
  feed: OfficeEvent[]
  onResolved: () => void
  onOpenProject: (id: string) => void
  onNewProject: () => void
  onGoTasks: () => void
}) {
  const running = overview?.tasksByStatus.running ?? 0
  const queued = overview?.tasksByStatus.queued ?? 0
  const dead = overview?.tasksByStatus.dead_letter ?? 0
  const activeProjects =
    overview?.projects.filter((p) => !['done', 'cancelled'].includes(p.status)).length ?? 0
  const costSeries = stats?.days.map((d) => d.costUsd) ?? []
  const doneSeries = stats?.days.map((d) => d.doneTasks) ?? []
  const projects = (overview?.projects ?? []).slice(0, 5)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="今日花費"
          value={fmtMoney(overview?.todayCostUsd ?? 0, 3)}
          spark={<SparkBars values={costSeries} color="#7c86ff" />}
          sub="近 7 日"
        />
        <StatCard
          label="今日完成任務"
          value={String(overview?.todayDoneTasks ?? 0)}
          spark={<SparkBars values={doneSeries} color="#34d399" />}
          sub="近 7 日"
        />
        <StatCard label="執行中" value={String(running)} sub={`排隊 ${queued}`} onClick={onGoTasks} />
        <StatCard label="進行中專案" value={String(activeProjects)} sub={`累計 ${fmtMoney(stats?.totalCostUsd ?? 0)}`} />
        <StatCard
          label="待我決策"
          value={String(overview?.pendingDecisions ?? 0)}
          tone={(overview?.pendingDecisions ?? 0) > 0 ? 'amber' : undefined}
          sub={(overview?.pendingDecisions ?? 0) > 0 ? '需要你批示' : '沒有待決'}
        />
        <StatCard
          label="卡死待處置"
          value={String(dead)}
          tone={dead > 0 ? 'red' : undefined}
          sub={dead > 0 ? '到任務頁處理' : '一切正常'}
          onClick={dead > 0 ? onGoTasks : undefined}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="專案快照"
              hint={`${activeProjects} 個進行中`}
              right={
                <button onClick={onNewProject} className="text-[11px] text-[#9ba3ff] transition-colors hover:text-[#c3c8ff]">
                  ＋ 交辦專案
                </button>
              }
            />
            {projects.length === 0 ? (
              <EmptyState
                icon={<FolderKanban size={18} />}
                title="公司還沒有專案"
                hint="丟一個目標給公司,PM 沛沛會追問細節、寫 PRD、拆里程碑,然後整間公司開始動。"
                action={
                  <button onClick={onNewProject} className={primaryBtn}>
                    <Plus size={13} strokeWidth={2.5} /> 交辦第一個專案
                  </button>
                }
              />
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {projects.map((p) => {
                  const progress =
                    p.total_milestones > 0
                      ? Math.round((p.done_milestones / p.total_milestones) * 100)
                      : 0
                  return (
                    <button
                      key={p.id}
                      onClick={() => onOpenProject(p.id)}
                      className={`group flex w-full items-center gap-4 px-4 py-3 text-left ${hoverCls} rounded-none border-0`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium text-zinc-200 group-hover:text-white">
                          {p.name}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-zinc-600">
                          {p.active_milestone ? `現在:${p.active_milestone}` : p.goal}
                        </div>
                      </div>
                      <StatusPill meta={projectStatus(p.status)} />
                      <div className="hidden w-[130px] items-center gap-2 sm:flex">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                          <div
                            className="h-full rounded-full bg-[#7c86ff] transition-all duration-500"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                        <span className="tnum w-8 text-right text-[11px] text-zinc-500">{progress}%</span>
                      </div>
                      <span className="tnum hidden w-16 text-right text-[11px] text-zinc-500 md:block">
                        {fmtMoney(p.total_cost_usd)}
                      </span>
                      <ArrowRight
                        size={13}
                        className="text-zinc-700 transition-colors group-hover:text-zinc-400"
                      />
                    </button>
                  )
                })}
              </div>
            )}
          </Card>

          <ActivityFeed feed={feed} />
        </div>

        <div className="space-y-4">
          <DecisionInbox decisions={decisions} onResolved={onResolved} />
          <TeamPulse overview={overview} />
        </div>
      </div>
    </div>
  )
}

function StatCard({
  label,
  value,
  sub,
  spark,
  tone,
  onClick,
}: {
  label: string
  value: string
  sub?: string
  spark?: React.ReactNode
  tone?: 'amber' | 'red'
  onClick?: () => void
}) {
  const valueColor =
    tone === 'amber' && value !== '0'
      ? 'text-amber-300'
      : tone === 'red' && value !== '0'
        ? 'text-red-400'
        : 'text-zinc-100'
  const Comp = onClick ? 'button' : 'div'
  return (
    <Comp
      onClick={onClick}
      className={`rounded-lg border border-white/[0.07] bg-[#111114] px-4 py-3 text-left ${
        onClick ? hoverCls : ''
      }`}
    >
      <div className="text-[11px] text-zinc-500">{label}</div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <div>
          <div className={`tnum text-[20px] font-semibold leading-none ${valueColor}`}>{value}</div>
          {sub && <div className="mt-1.5 text-[10px] text-zinc-600">{sub}</div>}
        </div>
        {spark && <div className="shrink-0 pb-0.5">{spark}</div>}
      </div>
    </Comp>
  )
}

function TeamPulse({ overview }: { overview: Overview | null }) {
  const employees = overview?.employees ?? []
  const working = employees.filter((e) => e.state === 'working')
  return (
    <Card>
      <CardHeader title="團隊狀態" hint={`${working.length}/${employees.length} 在忙`} />
      <div className="space-y-0.5 p-2">
        {employees.length === 0 && (
          <p className="px-2 py-4 text-center text-[11px] text-zinc-600">載入中…</p>
        )}
        {employees.map((e) => (
          <div key={e.role} className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                e.state === 'working'
                  ? 'bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.7)]'
                  : 'bg-zinc-700'
              }`}
            />
            <span className="w-16 shrink-0 text-[12px] text-zinc-300">{e.displayName}</span>
            <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-600">
              {e.state === 'working' ? e.currentTask : '待命中'}
            </span>
          </div>
        ))}
      </div>
    </Card>
  )
}
