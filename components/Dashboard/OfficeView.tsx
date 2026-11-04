'use client'

import type { EmployeeView, OfficeEvent } from './api'
import { eventToText, roleName } from './eventText'

import { avatarUrl } from './avatar'
import { DropZone } from './DropZone'

const BADGES: Record<string, string> = {
  coo: '📊', pm: '📋', architect: '🏛️', coder: '⌨️', qa: '🔍',
  designer: '🎨', researcher: '🔭', scribe: '📚', devops: '🚀',
}

/**
 * Phase 6 彩蛋:辦公室視圖。每張桌子都是 /overview 的真實狀態,
 * 氣泡是事件流裡真實發生的事 — 不演。
 */
export function OfficeView({
  employees,
  feed,
  onDm,
}: {
  employees: EmployeeView[]
  feed: OfficeEvent[]
  onDm: (role: string) => void
}) {
  // 每個員工最近一句真實動態(30 秒內)當對話氣泡
  const cutoff = Date.now() - 30_000
  const bubbles = new Map<string, string>()
  for (const event of feed) {
    if (!event.agent_role || Date.parse(event.ts) < cutoff) continue
    const text = eventToText(event)
    if (text) bubbles.set(event.agent_role, text)
  }

  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-300">🏢 辦公室(每個動作都是真實事件)</h2>
        <span className="text-[10px] text-gray-600">
          在忙 {employees.filter((e) => e.state === 'working').length}/{employees.length}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-4">
        {employees.map((employee) => {
          const working = employee.state === 'working'
          const bubble = bubbles.get(employee.role)
          return (
            <DropZone key={employee.role} scope="role" id={employee.role}>
            <button
              onClick={() => onDm(employee.role)}
              className={`relative flex flex-col items-center rounded-xl border p-4 text-center transition ${
                working
                  ? 'border-emerald-500/30 bg-emerald-500/[0.05] shadow-[0_0_20px_rgba(52,211,153,0.15)]'
                  : 'border-white/8 bg-white/[0.02] hover:border-violet-500/30'
              }`}
              title={employee.persona}
            >
              {bubble && (
                <div className="absolute -top-2 left-1/2 z-10 w-[95%] -translate-x-1/2 -translate-y-full rounded-lg border border-white/15 bg-[#1a1a2e] px-2 py-1 text-left text-[10px] leading-snug text-gray-300 shadow-xl">
                  {bubble.slice(0, 60)}
                  <div className="absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1 rotate-45 border-b border-r border-white/15 bg-[#1a1a2e]" />
                </div>
              )}
              <span className="relative inline-block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={avatarUrl(employee.role)}
                  alt={employee.displayName}
                  width={80}
                  height={80}
                  className={`rounded-full ring-2 transition-all ${
                    working
                      ? 'ring-emerald-400/70 shadow-[0_0_24px_rgba(52,211,153,0.35)] animate-bounce [animation-duration:2.5s]'
                      : 'ring-white/10 opacity-80 saturate-50'
                  }`}
                />
                <span className="absolute -bottom-1 -right-1 rounded-full bg-[#12121f] px-1 text-sm shadow">
                  {BADGES[employee.role] ?? '💼'}
                </span>
                {!working && <span className="absolute -top-1 -right-2 text-sm opacity-80">💤</span>}
              </span>
              {working && (
                <span className="mt-1 animate-pulse text-[10px] tracking-widest text-emerald-400">
                  ⌨️ 工作中…
                </span>
              )}
              <span className="mt-2 text-xs font-medium text-gray-200">{roleName(employee.role)}</span>
              <span className={`mt-0.5 line-clamp-2 text-[10px] ${working ? 'text-emerald-300' : 'text-gray-600'}`}>
                {working ? employee.currentTask : '待命中'}
              </span>
            </button>
            </DropZone>
          )
        })}
      </div>
    </section>
  )
}
