'use client'

import { useCallback, useState, type ReactNode } from 'react'

/** Wraps any element as a file drop target. Uploads via the engine and shows
 *  a highlight ring while dragging + a transient status. */
export function DropZone({
  scope,
  id,
  children,
  className = '',
  onUploaded,
}: {
  scope: 'project' | 'role'
  id: string
  children: ReactNode
  className?: string
  onUploaded?: (filenames: string[]) => void
}) {
  const [over, setOver] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  const onDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setOver(false)
      const files = Array.from(e.dataTransfer.files)
      if (files.length === 0) return
      setStatus(`上傳中… (${files.length})`)
      const done: string[] = []
      for (const file of files) {
        try {
          const res = await fetch(
            `/engine/upload?scope=${scope}&id=${encodeURIComponent(id)}&name=${encodeURIComponent(file.name)}`,
            { method: 'POST', body: file },
          )
          if (res.ok) done.push(file.name)
        } catch {
          /* per-file failure tolerated */
        }
      }
      setStatus(done.length === files.length ? `✅ 已收到 ${done.length} 個檔案` : `⚠️ ${done.length}/${files.length} 成功`)
      setTimeout(() => setStatus(null), 2500)
      if (done.length > 0) onUploaded?.(done)
    },
    [scope, id, onUploaded],
  )

  return (
    <div
      className={`relative ${className} ${over ? 'rounded-lg ring-2 ring-violet-400/70 ring-offset-0' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      {children}
      {(over || status) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-1 z-10 text-center">
          <span className="rounded-md bg-violet-600/90 px-2 py-0.5 text-[10px] text-white shadow">
            {status ?? '放開以上傳 📎'}
          </span>
        </div>
      )}
    </div>
  )
}
