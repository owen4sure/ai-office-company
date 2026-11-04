'use client'

import { useState } from 'react'
import { Building2, LayoutGrid } from 'lucide-react'
import { engineApi, type EmployeeView, type OfficeEvent } from '../api'
import { EmployeeWall } from '../EmployeeWall'
import { OfficeView } from '../OfficeView'

export function EmployeesPage({
  employees,
  feed,
  onDm,
}: {
  employees: EmployeeView[]
  feed: OfficeEvent[]
  onDm: (role: string) => void
}) {
  const [view, setView] = useState<'cards' | 'office'>('cards')

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] text-zinc-600">
          點卡片私訊;滑到卡片上點鉛筆可改名字(不影響工作);把檔案拖到員工卡上,他會讀完回覆重點。
        </p>
        <div className="flex overflow-hidden rounded-md border border-white/[0.09]">
          <ToggleBtn active={view === 'cards'} onClick={() => setView('cards')}>
            <LayoutGrid size={13} /> 名單
          </ToggleBtn>
          <ToggleBtn active={view === 'office'} onClick={() => setView('office')}>
            <Building2 size={13} /> 辦公室視圖
          </ToggleBtn>
        </div>
      </div>

      {view === 'cards' ? (
        <EmployeeWall
          employees={employees}
          onDm={onDm}
          onRename={async (role, displayName) => {
            await engineApi.renameAgent(role, displayName)
          }}
        />
      ) : (
        <OfficeView employees={employees} feed={feed} onDm={onDm} />
      )}
    </div>
  )
}

function ToggleBtn({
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
