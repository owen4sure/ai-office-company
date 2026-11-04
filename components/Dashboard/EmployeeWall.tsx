'use client'

import { useState } from 'react'
import { Check, MessageSquare, Pencil, X } from 'lucide-react'
import type { EmployeeView } from './api'
import { avatarUrl } from './avatar'
import { DropZone } from './DropZone'
import { inputCls } from './ui'

const ROLE_TITLES: Record<string, string> = {
  coo: '營運長 · 調度',
  pm: '產品經理 · 規劃',
  architect: '架構師 · 仲裁',
  coder: '工程師 · 施工',
  qa: '品管 · 驗收',
  designer: '設計師',
  researcher: '研究員',
  scribe: '文書 · 記錄',
  devops: '維運 · 部署',
}

/** Employee card grid (also used compactly on the overview page).
 *  Pass `onRename` to enable inline renaming (only the display name changes —
 *  the role that drives tools/model/assignment is never touched). */
export function EmployeeWall({
  employees,
  onDm,
  onRename,
}: {
  employees: EmployeeView[]
  onDm: (role: string) => void
  onRename?: (role: string, displayName: string) => Promise<void>
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  // Optimistic overrides so a rename shows instantly (before the next poll).
  const [renamed, setRenamed] = useState<Record<string, string>>({})

  function startEdit(role: string, current: string) {
    setEditing(role)
    setDraft(current)
  }

  async function save(role: string) {
    const name = draft.trim()
    if (!name || !onRename) {
      setEditing(null)
      return
    }
    setSaving(true)
    try {
      await onRename(role, name)
      setRenamed((m) => ({ ...m, [role]: name }))
      setEditing(null)
    } catch {
      /* keep the editor open so the user can retry */
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {employees.map((employee) => {
        const working = employee.state === 'working'
        const name = renamed[employee.role] ?? employee.displayName
        const isEditing = editing === employee.role
        return (
          <DropZone key={employee.role} scope="role" id={employee.role}>
            <div className="group relative flex items-start gap-3 rounded-lg border border-white/[0.07] bg-[#111114] p-4 transition-colors duration-150 hover:border-white/[0.14] hover:bg-[#141419]">
              <span className="relative shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={avatarUrl(employee.role, 96)}
                  alt={name}
                  width={44}
                  height={44}
                  className={`rounded-full ring-2 transition-shadow ${
                    working
                      ? 'ring-emerald-400/50 shadow-[0_0_14px_rgba(52,211,153,0.25)]'
                      : 'ring-white/10'
                  }`}
                />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#111114] ${
                    working ? 'bg-emerald-400' : 'bg-zinc-600'
                  }`}
                />
              </span>

              {isEditing ? (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <input
                      value={draft}
                      autoFocus
                      maxLength={40}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') save(employee.role)
                        if (e.key === 'Escape') setEditing(null)
                      }}
                      className={`${inputCls} w-full py-1 text-[13px]`}
                    />
                    <button
                      onClick={() => save(employee.role)}
                      disabled={saving || !draft.trim()}
                      className="shrink-0 rounded p-1 text-emerald-400 hover:bg-white/[0.06] disabled:opacity-40"
                      title="儲存"
                    >
                      <Check size={15} />
                    </button>
                    <button
                      onClick={() => setEditing(null)}
                      className="shrink-0 rounded p-1 text-zinc-500 hover:bg-white/[0.06]"
                      title="取消"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <span className="mt-1 block text-[10px] text-zinc-600">
                    只改顯示名稱,不影響他的工作
                  </span>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onDm(employee.role)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onDm(employee.role)
                    }
                  }}
                  className="min-w-0 flex-1 cursor-pointer text-left"
                  title={employee.persona}
                >
                  <span className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-zinc-100">{name}</span>
                    <span className="tnum rounded border border-white/[0.08] px-1 py-px text-[9px] text-zinc-600">
                      {employee.model}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[10px] text-zinc-600">
                    {ROLE_TITLES[employee.role] ?? employee.role}
                  </span>
                  <span
                    className={`mt-1.5 block truncate text-[11px] ${
                      working ? 'text-emerald-300/90' : 'text-zinc-600'
                    }`}
                  >
                    {working ? employee.currentTask : '待命中'}
                  </span>
                </div>
              )}

              {!isEditing && (
                <div className="mt-0.5 flex shrink-0 items-center gap-1">
                  {onRename && (
                    <button
                      onClick={() => startEdit(employee.role, name)}
                      className="rounded p-1 text-zinc-700 opacity-0 transition-colors hover:bg-white/[0.06] hover:text-[#9ba3ff] group-hover:opacity-100"
                      title="改名字"
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                  <MessageSquare
                    size={14}
                    className="text-zinc-700 transition-colors group-hover:text-[#9ba3ff]"
                  />
                </div>
              )}
            </div>
          </DropZone>
        )
      })}
    </div>
  )
}
