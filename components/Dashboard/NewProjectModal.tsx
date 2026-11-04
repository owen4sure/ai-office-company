'use client'

import { useRef, useState } from 'react'
import { Paperclip, X } from 'lucide-react'
import { engineApi } from './api'

export function NewProjectModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: () => void
}) {
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [trust, setTrust] = useState<'L0' | 'L1' | 'L2'>('L0')
  const [priority, setPriority] = useState(2)
  const [files, setFiles] = useState<File[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const addFiles = (list: FileList | null) => {
    if (!list) return
    setFiles((prev) => [...prev, ...Array.from(list)].slice(0, 10))
  }

  const submit = async () => {
    if (!name.trim() || !goal.trim()) {
      setError('專案名和目標都要填')
      return
    }
    setBusy('交辦中…')
    setError('')
    try {
      const res = await engineApi.createProject({
        name: name.trim(),
        goal: goal.trim(),
        trustLevel: trust,
        priority,
      })
      // Upload reference files into the new project so the PM (and the team)
      // can read them. Office files are auto-converted server-side.
      const pid = res.project?.id
      if (pid && files.length > 0) {
        for (let i = 0; i < files.length; i++) {
          const f = files[i]!
          setBusy(`上傳參考檔案 ${i + 1}/${files.length}…`)
          try {
            await fetch(`/engine/upload?scope=project&id=${encodeURIComponent(pid)}&name=${encodeURIComponent(f.name)}`, {
              method: 'POST',
              body: f,
            })
          } catch {
            /* per-file tolerance — a failed attachment shouldn't lose the project */
          }
        }
      }
      onCreated()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : '建立失敗')
      setBusy('')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#12121f] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-4 text-base font-semibold text-gray-100">交辦新專案</h3>

        <label className="mb-1 block text-xs text-gray-400">專案名</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例:記帳 SaaS MVP"
          className="mb-3 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-gray-100 outline-none focus:border-violet-500/50"
        />

        <label className="mb-1 block text-xs text-gray-400">目標(講人話就好,沛沛會追問細節寫成規格)</label>
        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setDragOver(false)
            addFiles(e.dataTransfer.files)
          }}
          rows={4}
          placeholder="例:做一個給小店家用的簡易記帳網頁,能記收支、看月報表…(可把參考檔案直接拖進這個框)"
          className={`mb-2 w-full rounded-lg border bg-white/[0.04] px-3 py-2 text-sm text-gray-100 outline-none transition-colors ${
            dragOver ? 'border-violet-400 bg-violet-500/10' : 'border-white/10 focus:border-violet-500/50'
          }`}
        />

        {/* attachments */}
        <div className="mb-3">
          <button
            onClick={() => fileInput.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-gray-400 transition-colors hover:border-white/20 hover:text-gray-200"
          >
            <Paperclip size={12} /> 附參考檔案(或拖進上面的框)
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          {files.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {files.map((f, i) => (
                <span key={i} className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-gray-300">
                  📎 <span className="max-w-[180px] truncate">{f.name}</span>
                  <button
                    onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                    className="text-gray-500 hover:text-red-400"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-gray-400">信任檔位</label>
            <select
              value={trust}
              onChange={(e) => setTrust(e.target.value as 'L0' | 'L1' | 'L2')}
              className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-gray-100 outline-none focus:border-violet-500/50"
            >
              <option value="L0">L0 陪跑 — 計畫和每個里程碑都等我簽核</option>
              <option value="L1">L1 半自主 — 只有方向性決策問我</option>
              <option value="L2">L2 全自主 — 跑到尾,看日報就好</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-400">優先級(0 最急)</label>
            <input
              type="number"
              min={0}
              max={9}
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value))}
              className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-gray-100 outline-none focus:border-violet-500/50"
            />
          </div>
        </div>

        {error && <p className="mb-3 text-xs text-red-400">{error}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-gray-400 hover:text-gray-200">
            取消
          </button>
          <button
            onClick={submit}
            disabled={!!busy}
            className="rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-violet-900/40 transition hover:brightness-110 disabled:opacity-50"
          >
            {busy || '交辦 →'}
          </button>
        </div>
      </div>
    </div>
  )
}
