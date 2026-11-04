'use client'

import {
  Brain,
  Building2,
  Eye,
  FolderKanban,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  Search,
  Settings,
  Users,
} from 'lucide-react'
import { Kbd } from './ui'

export type PageKey = 'overview' | 'projects' | 'tasks' | 'employees' | 'advisor' | 'memory' | 'files' | 'settings'

const NAV: Array<{ key: PageKey; label: string; icon: React.ReactNode }> = [
  { key: 'overview', label: '總覽', icon: <LayoutDashboard size={15} strokeWidth={1.8} /> },
  { key: 'projects', label: '專案', icon: <FolderKanban size={15} strokeWidth={1.8} /> },
  { key: 'tasks', label: '任務', icon: <ListChecks size={15} strokeWidth={1.8} /> },
  { key: 'employees', label: '員工', icon: <Users size={15} strokeWidth={1.8} /> },
  { key: 'advisor', label: '監工', icon: <Eye size={15} strokeWidth={1.8} /> },
  { key: 'memory', label: '記憶', icon: <Brain size={15} strokeWidth={1.8} /> },
  { key: 'files', label: '檔案', icon: <FolderOpen size={15} strokeWidth={1.8} /> },
  { key: 'settings', label: '設定', icon: <Settings size={15} strokeWidth={1.8} /> },
]

export function Sidebar({
  page,
  onNavigate,
  onOpenPalette,
  engineDown,
  pendingDecisions,
  workingCount,
}: {
  page: PageKey
  onNavigate: (page: PageKey) => void
  onOpenPalette: () => void
  engineDown: boolean
  pendingDecisions: number
  workingCount: number
}) {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 flex w-[216px] flex-col border-r border-white/[0.06] bg-[#0c0c0f]">
      <div className="flex items-center gap-2.5 px-4 pb-4 pt-5">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-[#5e6ad2] to-[#8b5cf6] shadow-[0_2px_10px_rgba(94,106,210,0.35)]">
          <Building2 size={14} strokeWidth={2} className="text-white" />
        </div>
        <div className="leading-tight">
          <div className="text-[13px] font-semibold tracking-wide text-zinc-100">AI Office</div>
          <div className="text-[10px] text-zinc-600">老闆室 · Boss Console</div>
        </div>
      </div>

      <button
        onClick={onOpenPalette}
        className="mx-3 mb-4 flex items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[12px] text-zinc-500 transition-colors hover:border-white/[0.15] hover:text-zinc-300"
      >
        <Search size={13} strokeWidth={2} />
        <span className="flex-1 text-left">搜尋 / 指令…</span>
        <Kbd>⌘K</Kbd>
      </button>

      <nav className="flex-1 space-y-0.5 px-3">
        {NAV.map((item) => {
          const active = page === item.key
          const badge =
            item.key === 'overview' && pendingDecisions > 0 ? pendingDecisions : null
          return (
            <button
              key={item.key}
              onClick={() => onNavigate(item.key)}
              className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] transition-colors duration-150 ${
                active
                  ? 'bg-white/[0.07] font-medium text-zinc-100'
                  : 'text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-300'
              }`}
            >
              <span className={active ? 'text-[#9ba3ff]' : 'text-zinc-600'}>{item.icon}</span>
              <span className="flex-1 text-left">{item.label}</span>
              {badge !== null && (
                <span className="tnum rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                  {badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="border-t border-white/[0.06] px-4 py-3">
        <div className="flex items-center gap-2 text-[11px]">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              engineDown ? 'bg-red-400' : 'bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.7)]'
            }`}
          />
          <span className={engineDown ? 'text-red-300' : 'text-zinc-500'}>
            {engineDown ? '引擎離線' : '引擎運轉中'}
          </span>
          {!engineDown && (
            <span className="tnum ml-auto text-[10px] text-zinc-600">{workingCount} 人在忙</span>
          )}
        </div>
      </div>
    </aside>
  )
}
