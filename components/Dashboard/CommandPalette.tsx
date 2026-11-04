'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Brain,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Plus,
  Settings,
  Users,
} from 'lucide-react'
import type { EmployeeView, ProjectView } from './api'
import type { PageKey } from './Sidebar'
import { Kbd } from './ui'

interface Command {
  id: string
  group: '頁面' | '動作' | '專案' | '員工'
  label: string
  hint?: string
  icon: React.ReactNode
  keywords: string
  run: () => void
}

export function CommandPalette({
  open,
  onClose,
  projects,
  employees,
  onNavigate,
  onNewProject,
  onDm,
  onOpenProject,
}: {
  open: boolean
  onClose: () => void
  projects: ProjectView[]
  employees: EmployeeView[]
  onNavigate: (page: PageKey) => void
  onNewProject: () => void
  onDm: (role: string) => void
  onOpenProject: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const commands = useMemo<Command[]>(() => {
    const pages: Array<{ key: PageKey; label: string; icon: React.ReactNode }> = [
      { key: 'overview', label: '總覽', icon: <LayoutDashboard size={14} /> },
      { key: 'projects', label: '專案', icon: <FolderKanban size={14} /> },
      { key: 'tasks', label: '任務', icon: <ListChecks size={14} /> },
      { key: 'employees', label: '員工', icon: <Users size={14} /> },
      { key: 'memory', label: '記憶', icon: <Brain size={14} /> },
      { key: 'settings', label: '設定', icon: <Settings size={14} /> },
    ]
    return [
      {
        id: 'new-project',
        group: '動作' as const,
        label: '交辦新專案',
        hint: '丟一個目標給公司',
        icon: <Plus size={14} />,
        keywords: '交辦 新專案 new project create',
        run: onNewProject,
      },
      ...pages.map((p) => ({
        id: `page-${p.key}`,
        group: '頁面' as const,
        label: `前往 ${p.label}`,
        icon: p.icon,
        keywords: `${p.label} ${p.key} goto page`,
        run: () => onNavigate(p.key),
      })),
      ...projects.map((p) => ({
        id: `project-${p.id}`,
        group: '專案' as const,
        label: p.name,
        hint: p.goal.slice(0, 40),
        icon: <FolderKanban size={14} />,
        keywords: `${p.name} ${p.goal} project`,
        run: () => onOpenProject(p.id),
      })),
      ...employees.map((e) => ({
        id: `dm-${e.role}`,
        group: '員工' as const,
        label: `私訊 ${e.displayName}`,
        hint: e.state === 'working' ? '工作中' : '待命中',
        icon: <MessageSquare size={14} />,
        keywords: `${e.displayName} ${e.role} dm 私訊 message`,
        run: () => onDm(e.role),
      })),
    ]
  }, [projects, employees, onNavigate, onNewProject, onDm, onOpenProject])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.keywords.toLowerCase().includes(q),
    )
  }, [commands, query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setCursor(0)
      // Focus after mount tick
      const t = setTimeout(() => inputRef.current?.focus(), 10)
      return () => clearTimeout(t)
    }
    return undefined
  }, [open])

  useEffect(() => {
    setCursor(0)
  }, [query])

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${cursor}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  if (!open) return null

  const pick = (cmd: Command) => {
    onClose()
    cmd.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursor((c) => Math.min(c + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursor((c) => Math.max(c - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const cmd = filtered[cursor]
      if (cmd) pick(cmd)
    } else if (e.key === 'Escape') {
      onClose()
    }
  }

  let lastGroup: string | null = null

  return (
    <div
      className="db-overlay fixed inset-0 z-[70] flex items-start justify-center bg-black/55 pt-[16vh] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="db-pop w-full max-w-[560px] overflow-hidden rounded-xl border border-white/[0.1] bg-[#141418] shadow-[0_24px_80px_rgba(0,0,0,0.6)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-4">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="輸入以搜尋專案、員工,或執行動作…"
            className="h-12 flex-1 bg-transparent text-[14px] text-zinc-100 outline-none placeholder:text-zinc-600"
          />
          <Kbd>esc</Kbd>
        </div>
        <div ref={listRef} className="max-h-[320px] overflow-y-auto p-1.5">
          {filtered.length === 0 && (
            <p className="px-3 py-8 text-center text-[12px] text-zinc-600">
              找不到「{query}」— 換個關鍵字試試
            </p>
          )}
          {filtered.map((cmd, idx) => {
            const showGroup = cmd.group !== lastGroup
            lastGroup = cmd.group
            return (
              <div key={cmd.id}>
                {showGroup && (
                  <div className="px-2.5 pb-1 pt-2.5 text-[10px] font-medium uppercase tracking-widest text-zinc-600">
                    {cmd.group}
                  </div>
                )}
                <button
                  data-idx={idx}
                  onClick={() => pick(cmd)}
                  onMouseEnter={() => setCursor(idx)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors ${
                    idx === cursor ? 'bg-white/[0.07]' : ''
                  }`}
                >
                  <span className={idx === cursor ? 'text-[#9ba3ff]' : 'text-zinc-600'}>
                    {cmd.icon}
                  </span>
                  <span className="flex-1 truncate text-[13px] text-zinc-200">{cmd.label}</span>
                  {cmd.hint && (
                    <span className="max-w-[180px] truncate text-[11px] text-zinc-600">{cmd.hint}</span>
                  )}
                  {idx === cursor && <ArrowRight size={12} className="text-zinc-500" />}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
