'use client'

import { useEffect, useState } from 'react'
import type { EmployeeView, ProjectView } from './api'
import { avatarUrl } from './avatar'

/**
 * Global drop layer: the moment files are dragged into the window from the
 * OS, a full-screen target grid appears (every employee + every project).
 * Window-level preventDefault also stops the browser from navigating to the
 * dropped file — the reason drops "did nothing" before.
 */
export function GlobalDrop({
  employees,
  projects,
  onUploaded,
}: {
  employees: EmployeeView[]
  projects: ProjectView[]
  onUploaded: () => void
}) {
  const [active, setActive] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth += 1
      setActive(true)
    }
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setActive(false)
    }
    const drop = (e: DragEvent) => {
      // Swallow drops that miss every target so the browser never navigates.
      e.preventDefault()
      depth = 0
      setActive(false)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  const upload = async (scope: 'project' | 'role', id: string, label: string, files: File[]) => {
    setStatus(`上傳給 ${label} 中…`)
    let ok = 0
    for (const file of files) {
      try {
        const res = await fetch(
          `/engine/upload?scope=${scope}&id=${encodeURIComponent(id)}&name=${encodeURIComponent(file.name)}`,
          { method: 'POST', body: file },
        )
        if (res.ok) ok += 1
      } catch {
        /* per-file tolerance */
      }
    }
    setStatus(ok === files.length ? `✅ ${label} 收到 ${ok} 個檔案` : `⚠️ ${ok}/${files.length} 成功`)
    setTimeout(() => setStatus(null), 3000)
    onUploaded()
  }

  const zone = (scope: 'project' | 'role', id: string, label: string, img?: string) => (
    <button
      key={`${scope}-${id}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
        setActive(false)
        const files = Array.from(e.dataTransfer.files)
        if (files.length > 0) void upload(scope, id, label, files)
      }}
      className="flex items-center gap-2.5 rounded-xl border-2 border-dashed border-white/20 bg-white/[0.04] px-4 py-3 text-left transition hover:border-violet-400 hover:bg-violet-500/15"
    >
      {img && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img} alt="" width={32} height={32} className="rounded-full" />
      )}
      <span className="text-[13px] text-zinc-100">{label}</span>
    </button>
  )

  return (
    <>
      {active && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-black/85 p-10 backdrop-blur-sm">
          <div className="text-center">
            <div className="text-lg font-semibold text-zinc-100">把檔案丟給誰?</div>
            <div className="mt-1 text-[12px] text-zinc-500">
              丟給員工=他會讀完回覆你重點;丟給專案=放進專案資料夾讓團隊使用
            </div>
          </div>
          {projects.filter((p) => !['done', 'cancelled'].includes(p.status)).length > 0 && (
            <div className="flex max-w-3xl flex-wrap justify-center gap-2.5">
              {projects
                .filter((p) => !['done', 'cancelled'].includes(p.status))
                .slice(0, 8)
                .map((p) => zone('project', p.id, `📁 ${p.name}`))}
            </div>
          )}
          <div className="grid max-w-3xl grid-cols-3 gap-2.5">
            {employees.map((e) => zone('role', e.role, e.displayName, avatarUrl(e.role, 40)))}
          </div>
        </div>
      )}
      {status && (
        <div className="fixed bottom-6 left-1/2 z-[101] -translate-x-1/2 rounded-lg bg-violet-600 px-4 py-2 text-[12px] text-white shadow-2xl">
          {status}
        </div>
      )}
    </>
  )
}
