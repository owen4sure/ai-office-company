'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Radio } from 'lucide-react'
import type { OfficeEvent } from './api'
import { eventToText, roleName } from './eventText'
import { relativeTime } from './time'
import { Card, CardHeader, Chip, EmptyState } from './ui'

type FilterKey = 'all' | 'task' | 'talk' | 'project' | 'system'

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'task', label: '任務' },
  { key: 'talk', label: '對話' },
  { key: 'project', label: '專案' },
  { key: 'system', label: '系統' },
]

function categoryOf(type: string): Exclude<FilterKey, 'all'> {
  if (type.startsWith('task_') || type.startsWith('qa_') || type.startsWith('arbitration_'))
    return 'task'
  if (['message_sent', 'teammate_consulted', 'agent_said'].includes(type)) return 'talk'
  if (
    type.startsWith('project_') ||
    type.startsWith('milestone_') ||
    type.startsWith('plan') ||
    type === 'decision_resolved'
  )
    return 'project'
  return 'system'
}

export function ActivityFeed({ feed }: { feed: OfficeEvent[] }) {
  const [filter, setFilter] = useState<FilterKey>('all')
  const bottomRef = useRef<HTMLDivElement>(null)
  // Re-render every 30s so relative times stay honest without polling churn.
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  const lines = useMemo(() => {
    return feed
      .map((event) => ({ event, text: eventToText(event), cat: categoryOf(event.type) }))
      .filter((l): l is { event: OfficeEvent; text: string; cat: Exclude<FilterKey, 'all'> } =>
        l.text !== null && (filter === 'all' || l.cat === filter),
      )
      .slice(-80)
  }, [feed, filter])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: 0, task: 0, talk: 0, project: 0, system: 0 }
    for (const event of feed) {
      if (eventToText(event) === null) continue
      c.all = (c.all ?? 0) + 1
      const cat = categoryOf(event.type)
      c[cat] = (c[cat] ?? 0) + 1
    }
    return c
  }, [feed])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [lines.length])

  return (
    <Card>
      <CardHeader
        title="公司動態"
        hint="即時事件流"
        right={
          <div className="flex gap-1.5">
            {FILTERS.map((f) => (
              <Chip
                key={f.key}
                active={filter === f.key}
                onClick={() => setFilter(f.key)}
                count={counts[f.key] ?? 0}
              >
                {f.label}
              </Chip>
            ))}
          </div>
        }
      />
      <div className="max-h-[340px] overflow-y-auto px-4 py-2">
        {lines.length === 0 && (
          <EmptyState
            icon={<Radio size={16} />}
            title="還沒有動態"
            hint="辦公室很安靜。交辦一個專案或私訊員工,這裡就會開始跳真實事件。"
          />
        )}
        {lines.map(({ event, text }) => (
          <div
            key={event.id}
            className="group flex items-baseline gap-3 border-b border-white/[0.04] py-[7px] text-[12px] last:border-0"
          >
            <span className="w-[64px] shrink-0 text-[10px] text-zinc-600">
              {relativeTime(event.ts)}
            </span>
            <span className="w-[68px] shrink-0 truncate text-[11px] font-medium text-[#8f97e8]">
              {roleName(event.agent_role)}
            </span>
            <span className="min-w-0 flex-1 leading-relaxed text-zinc-400 group-hover:text-zinc-300">
              {text}
            </span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </Card>
  )
}
