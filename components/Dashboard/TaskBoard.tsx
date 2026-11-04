'use client'

import { useState } from 'react'
import { isWaitingOnBoss, type TaskRow } from './api'
import { avatarUrl } from './avatar'
import { TASK_COLUMNS, taskStatus } from './statusMeta'
import { fmtDuration, fmtMoney, relativeTime } from './time'
import { StatusPill } from './ui'

/** Which engine status a drop on each column maps to (only human-legal ones). */
const COL_DROP: Record<string, string> = { queued: 'queued', review: 'review', done: 'done' }

/** status → column keys the boss may legally drag a card onto — mirrors the
 *  engine's humanTargets, so illegal columns never light up during a drag. */
const DRAG_OK: Record<string, string[]> = {
  rejected: ['queued', 'review'],
  failed: ['queued'],
  dead_letter: ['queued'],
  blocked: ['queued'],
  review: ['done'],
}

/** Kanban board — cards are clickable (open the work item) and draggable
 *  (only onto columns the state machine allows). */
export function TaskBoard({
  tasks,
  nameOf,
  activeGroup,
  onOpen,
  onMove,
}: {
  tasks: TaskRow[]
  nameOf: (role: string | null) => string
  activeGroup: string
  onOpen: (id: string) => void
  onMove: (id: string, toStatus: string) => void
}) {
  const columns =
    activeGroup === 'all' ? TASK_COLUMNS : TASK_COLUMNS.filter((c) => c.key === activeGroup)
  const [dragging, setDragging] = useState<{ id: string; status: string } | null>(null)

  const columnAcceptsDrag = (colKey: string) =>
    dragging != null && (DRAG_OK[dragging.status] ?? []).includes(colKey)

  return (
    <div
      className="grid gap-3"
      style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
    >
      {columns.map((col) => {
        const colTasks = tasks.filter((t) => col.statuses.includes(t.status)).slice(0, 30)
        const droppable = columnAcceptsDrag(col.key)
        return (
          <div
            key={col.key}
            onDragOver={(e) => {
              if (droppable) e.preventDefault()
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (droppable && dragging) onMove(dragging.id, COL_DROP[col.key]!)
              setDragging(null)
            }}
            className={`min-w-0 rounded-lg transition-colors ${
              droppable ? 'bg-[#5e6ad2]/[0.06] ring-1 ring-[#5e6ad2]/40' : ''
            }`}
          >
            <div className="mb-2 flex items-center gap-2 px-1 pt-1">
              <span className={`h-1.5 w-1.5 rounded-full ${col.accent}`} />
              <span className="text-[11px] font-semibold tracking-wide text-zinc-300">{col.title}</span>
              <span className="tnum text-[10px] text-zinc-600">{colTasks.length}</span>
            </div>
            <div className="space-y-2 px-1 pb-1">
              {colTasks.length === 0 && (
                <div className="rounded-lg border border-dashed border-white/[0.06] px-3 py-6 text-center text-[11px] text-zinc-700">
                  {droppable ? '放這裡' : '沒有任務'}
                </div>
              )}
              {colTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  nameOf={nameOf}
                  onOpen={onOpen}
                  onDragStart={() => setDragging({ id: task.id, status: task.status })}
                  onDragEnd={() => setDragging(null)}
                  dimmed={dragging != null && dragging.id !== task.id}
                />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function TaskCard({
  task,
  nameOf,
  onOpen,
  onDragStart,
  onDragEnd,
  dimmed,
}: {
  task: TaskRow
  nameOf: (role: string | null) => string
  onOpen: (id: string) => void
  onDragStart: () => void
  onDragEnd: () => void
  dimmed: boolean
}) {
  const meta = taskStatus(task.status)
  const retries = task.retry_count + task.qa_rejections
  const draggable = (DRAG_OK[task.status] ?? []).length > 0
  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(task.id)}
      className={`cursor-pointer rounded-lg border bg-[#111114] p-3 transition-all duration-150 hover:bg-[#141419] ${
        isWaitingOnBoss(task)
          ? 'border-amber-400/40 hover:border-amber-400/60'
          : 'border-white/[0.07] hover:border-white/[0.16]'
      } ${draggable ? 'active:cursor-grabbing' : ''} ${dimmed ? 'opacity-40' : ''}`}
    >
      {isWaitingOnBoss(task) && (
        <div className="mb-1.5 inline-flex items-center gap-1 rounded bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
          ⏳ 等你回覆
        </div>
      )}
      <div className="text-[12px] font-medium leading-snug text-zinc-200">{task.title}</div>
      {task.project_name && (
        <div className="mt-1 truncate text-[10px] text-zinc-600">{task.project_name}</div>
      )}
      <div className="mt-2.5 flex items-center gap-2">
        {task.assignee_role ? (
          <span className="flex min-w-0 items-center gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={avatarUrl(task.assignee_role, 32)}
              alt=""
              width={16}
              height={16}
              className="rounded-full ring-1 ring-white/10"
            />
            <span className="truncate text-[10px] text-zinc-500">{nameOf(task.assignee_role)}</span>
          </span>
        ) : (
          <span className="text-[10px] text-zinc-700">未指派</span>
        )}
        <span className="ml-auto flex items-center gap-2 text-[10px] text-zinc-600">
          {retries > 0 && (
            <span className="tnum rounded bg-amber-400/10 px-1 py-px text-amber-400/80">↻{retries}</span>
          )}
          {task.cost_usd > 0 && <span className="tnum">{fmtMoney(task.cost_usd)}</span>}
          {task.duration_sec > 0 && <span className="tnum">{fmtDuration(task.duration_sec)}</span>}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-white/[0.05] pt-2">
        <StatusPill meta={meta} />
        <span className="text-[10px] text-zinc-700">{relativeTime(task.updated_at)}</span>
      </div>
    </div>
  )
}
