'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Columns3, ListChecks, Table2 } from 'lucide-react'
import { engineApi, type EmployeeView, type TaskRow } from '../api'
import { TASK_COLUMNS } from '../statusMeta'
import { TaskBoard } from '../TaskBoard'
import { TaskTable } from '../TaskTable'
import { WorkItemDetail } from '../WorkItemDetail'
import { Card, Chip, EmptyState } from '../ui'

const POLL_MS = 4000

export function TasksPage({ employees }: { employees: EmployeeView[] }) {
  const [tasks, setTasks] = useState<TaskRow[] | null>(null)
  const [view, setView] = useState<'board' | 'table'>('board')
  const [group, setGroup] = useState<string>('all')
  const [openId, setOpenId] = useState<string | null>(null)

  const reload = useCallback(() => {
    engineApi
      .tasks()
      .then((r) => setTasks(r.tasks))
      .catch(() => null)
  }, [])

  useEffect(() => {
    reload()
    const timer = setInterval(reload, POLL_MS)
    return () => clearInterval(timer)
  }, [reload])

  const move = useCallback(
    (id: string, toStatus: string) => {
      engineApi
        .setTaskStatus(id, toStatus)
        .then(reload)
        .catch(() => null)
    },
    [reload],
  )

  const nameOf = useMemo(() => {
    const map = new Map(employees.map((e) => [e.role, e.displayName]))
    return (role: string | null) => (role ? map.get(role) ?? role : '未指派')
  }, [employees])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: tasks?.length ?? 0 }
    for (const col of TASK_COLUMNS) {
      c[col.key] = (tasks ?? []).filter((t) => col.statuses.includes(t.status)).length
    }
    return c
  }, [tasks])

  const filtered = useMemo(() => {
    if (!tasks) return []
    if (group === 'all') return tasks
    const col = TASK_COLUMNS.find((c) => c.key === group)
    return col ? tasks.filter((t) => col.statuses.includes(t.status)) : tasks
  }, [tasks, group])

  if (tasks !== null && tasks.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<ListChecks size={18} />}
          title="還沒有任務"
          hint="任務由專案的里程碑自動拆出來,也可以私訊員工直接交辦一件事。"
        />
      </Card>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <Chip active={group === 'all'} onClick={() => setGroup('all')} count={counts.all ?? 0}>
            全部
          </Chip>
          {TASK_COLUMNS.map((col) => (
            <Chip
              key={col.key}
              active={group === col.key}
              onClick={() => setGroup(col.key)}
              count={counts[col.key] ?? 0}
            >
              {col.title}
            </Chip>
          ))}
        </div>
        <div className="flex overflow-hidden rounded-md border border-white/[0.09]">
          <ViewBtn active={view === 'board'} onClick={() => setView('board')}>
            <Columns3 size={13} /> 看板
          </ViewBtn>
          <ViewBtn active={view === 'table'} onClick={() => setView('table')}>
            <Table2 size={13} /> 表格
          </ViewBtn>
        </div>
      </div>

      {tasks === null ? (
        <Card>
          <p className="py-12 text-center text-[12px] text-zinc-600">載入任務中…</p>
        </Card>
      ) : view === 'board' ? (
        <TaskBoard tasks={filtered} nameOf={nameOf} activeGroup={group} onOpen={setOpenId} onMove={move} />
      ) : (
        <TaskTable tasks={filtered} nameOf={nameOf} onOpen={setOpenId} />
      )}

      <WorkItemDetail
        taskId={openId}
        nameOf={nameOf}
        onClose={() => setOpenId(null)}
        onChanged={reload}
      />
    </div>
  )
}

function ViewBtn({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] transition-colors duration-150 ${
        active ? 'bg-white/[0.08] text-zinc-100' : 'text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-300'
      }`}
    >
      {children}
    </button>
  )
}
