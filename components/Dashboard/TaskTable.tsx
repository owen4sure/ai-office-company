'use client'

import type { TaskRow } from './api'
import { avatarUrl } from './avatar'
import { taskStatus } from './statusMeta'
import { fmtDuration, fmtMoney, relativeTime } from './time'
import { Card, StatusPill } from './ui'

/** Dense professional table view of tasks. Rows open the work item. */
export function TaskTable({
  tasks,
  nameOf,
  onOpen,
}: {
  tasks: TaskRow[]
  nameOf: (role: string | null) => string
  onOpen: (id: string) => void
}) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse text-left">
        <thead>
          <tr className="border-b border-white/[0.07] text-[10px] uppercase tracking-widest text-zinc-600">
            <Th className="w-[36%]">任務</Th>
            <Th>專案</Th>
            <Th>狀態</Th>
            <Th>負責人</Th>
            <Th align="right">耗時</Th>
            <Th align="right">成本</Th>
            <Th align="right">重試</Th>
            <Th align="right">更新</Th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const retries = task.retry_count + task.qa_rejections
            return (
              <tr
                key={task.id}
                onClick={() => onOpen(task.id)}
                className="cursor-pointer border-b border-white/[0.04] transition-colors duration-100 last:border-0 hover:bg-white/[0.025]"
              >
                <Td>
                  <div className="max-w-[420px] truncate text-[12px] font-medium text-zinc-200">
                    {task.title}
                  </div>
                </Td>
                <Td>
                  <span className="block max-w-[160px] truncate text-[11px] text-zinc-500">
                    {task.project_name ?? '—'}
                  </span>
                </Td>
                <Td>
                  <StatusPill meta={taskStatus(task.status)} />
                </Td>
                <Td>
                  {task.assignee_role ? (
                    <span className="flex items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={avatarUrl(task.assignee_role, 32)}
                        alt=""
                        width={18}
                        height={18}
                        className="rounded-full ring-1 ring-white/10"
                      />
                      <span className="text-[11px] text-zinc-400">{nameOf(task.assignee_role)}</span>
                    </span>
                  ) : (
                    <span className="text-[11px] text-zinc-700">未指派</span>
                  )}
                </Td>
                <Td align="right">
                  <span className="tnum text-[11px] text-zinc-500">
                    {fmtDuration(task.duration_sec)}
                  </span>
                </Td>
                <Td align="right">
                  <span className="tnum text-[11px] text-zinc-400">
                    {task.cost_usd > 0 ? fmtMoney(task.cost_usd, 3) : '—'}
                  </span>
                </Td>
                <Td align="right">
                  {retries > 0 ? (
                    <span className="tnum text-[11px] text-amber-400/80">{retries}</span>
                  ) : (
                    <span className="text-[11px] text-zinc-700">0</span>
                  )}
                </Td>
                <Td align="right">
                  <span className="whitespace-nowrap text-[11px] text-zinc-600">
                    {relativeTime(task.updated_at)}
                  </span>
                </Td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Card>
  )
}

function Th({
  children,
  className = '',
  align,
}: {
  children: React.ReactNode
  className?: string
  align?: 'right'
}) {
  return (
    <th
      className={`px-4 py-2.5 font-medium ${align === 'right' ? 'text-right' : ''} ${className}`}
    >
      {children}
    </th>
  )
}

function Td({
  children,
  align,
}: {
  children: React.ReactNode
  align?: 'right'
}) {
  return <td className={`px-4 py-2.5 ${align === 'right' ? 'text-right' : ''}`}>{children}</td>
}
