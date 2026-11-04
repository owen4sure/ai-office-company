'use client'

import { useCallback, useEffect, useState } from 'react'
import { File, Folder, RefreshCw, Save, Trash2 } from 'lucide-react'
import { Card, CardHeader, Chip, EmptyState, ghostBtn, primaryBtn } from '../ui'

interface FileEntry {
  name: string
  path: string
  displayPath: string
  isDir: boolean
  isBinary: boolean
  size: number
  modified: number
}

const QUICK_JUMPS: Array<{ label: string; path: string }> = [
  { label: '上傳收件匣', path: '~/.ai-office/inbox' },
  { label: '專案檔案', path: '~/.ai-office/projects' },
  { label: '記憶筆記本', path: '~/.ai-office/wiki' },
  { label: '員工工作區', path: '~/.ai-office-workspace' },
]

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function FilesPage() {
  const [currentDir, setCurrentDir] = useState('~/.ai-office')
  const [entries, setEntries] = useState<FileEntry[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [binaryNotice, setBinaryNotice] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)

  const notify = useCallback((msg: string, ok = true) => {
    setToast({ msg, ok })
    setTimeout(() => setToast(null), 2500)
  }, [])

  const load = useCallback(
    async (dir: string) => {
      try {
        const res = await fetch(`/api/files?action=list&path=${encodeURIComponent(dir)}`)
        const data = await res.json()
        if (data.error) notify(`載入失敗:${data.error}`, false)
        else setEntries(data.files ?? [])
      } catch {
        notify('無法連線', false)
      }
    },
    [notify],
  )

  useEffect(() => {
    setEntries(null)
    void load(currentDir)
  }, [currentDir, load])

  async function openFile(path: string) {
    if (dirty && !confirm('有未儲存的變更,確定放棄?')) return
    setBinaryNotice(null)
    try {
      const res = await fetch(`/api/files?action=read&path=${encodeURIComponent(path)}`)
      const data = await res.json()
      if (data.error) return notify(`無法讀取:${data.error}`, false)
      if (data.binary) {
        setSelected(path)
        setBinaryNotice(`這是二進位檔案(${fmtSize(data.size)}),不支援線上預覽/編輯,只能刪除。`)
        setContent('')
        setDirty(false)
        return
      }
      setSelected(path)
      setContent(data.content ?? '')
      setDirty(false)
    } catch {
      notify('讀取失敗', false)
    }
  }

  async function save() {
    if (!selected || !dirty) return
    setSaving(true)
    try {
      const res = await fetch('/api/files', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: selected, content }),
      })
      const data = await res.json()
      if (data.ok) {
        setDirty(false)
        notify('已儲存')
      } else notify(`儲存失敗:${data.error}`, false)
    } catch {
      notify('儲存失敗', false)
    } finally {
      setSaving(false)
    }
  }

  async function remove(path: string) {
    try {
      const res = await fetch(`/api/files?path=${encodeURIComponent(path)}`, { method: 'DELETE' })
      const data = await res.json()
      if (!data.ok) {
        notify(`刪除失敗:${data.error}`, false)
        setConfirming(null)
        return
      }
      if (selected === path) {
        setSelected(null)
        setContent('')
        setBinaryNotice(null)
      }
      setConfirming(null)
      notify('已刪除')
      void load(currentDir)
    } catch {
      notify('刪除失敗', false)
      setConfirming(null)
    }
  }

  const parts = currentDir.replace(/^~\//, '').split('/').filter(Boolean)
  const crumbs = [{ label: '~', path: '~' }, ...parts.map((p, i) => ({ label: p, path: '~/' + parts.slice(0, i + 1).join('/') }))]
  const selectedName = selected?.split('/').pop() ?? null

  return (
    <Card className="relative flex h-[calc(100vh-140px)] flex-col">
      <CardHeader
        title="檔案總管"
        hint="上傳收件匣、專案檔案、記憶筆記本——看得到、改得動、刪得掉"
        right={
          <div className="flex items-center gap-1.5">
            {QUICK_JUMPS.map((q) => (
              <Chip key={q.path} active={currentDir === q.path} onClick={() => setCurrentDir(q.path)}>
                {q.label}
              </Chip>
            ))}
            <button onClick={() => load(currentDir)} className={ghostBtn} title="重新整理">
              <RefreshCw size={13} />
            </button>
          </div>
        }
      />

      <div className="flex items-center gap-1 border-b border-white/[0.06] px-4 py-2 text-[11px] text-zinc-500">
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <span className="text-zinc-700">/</span>}
            <button onClick={() => setCurrentDir(c.path)} className="hover:text-zinc-200">
              {c.label}
            </button>
          </span>
        ))}
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="w-64 shrink-0 overflow-y-auto border-r border-white/[0.06]">
          {entries === null ? (
            <p className="px-4 py-6 text-center text-[12px] text-zinc-600">載入中…</p>
          ) : entries.length === 0 ? (
            <EmptyState icon={<Folder size={16} />} title="空資料夾" />
          ) : (
            entries.map((e) => (
              <div
                key={e.path}
                onClick={() => (e.isDir ? setCurrentDir(e.displayPath || e.path) : openFile(e.path))}
                className={`group flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[12px] transition-colors hover:bg-white/[0.04] ${
                  selected === e.path ? 'bg-[#7c86ff1a] text-[#aab2ff]' : 'text-zinc-300'
                }`}
              >
                {e.isDir ? <Folder size={13} className="shrink-0 text-zinc-600" /> : <File size={13} className="shrink-0 text-zinc-600" />}
                <span className="flex-1 truncate">{e.name}</span>
                {!e.isDir && (
                  <button
                    onClick={(ev) => {
                      ev.stopPropagation()
                      setConfirming(e.path)
                    }}
                    className="shrink-0 rounded p-0.5 text-zinc-700 opacity-0 transition-colors hover:text-red-400 group-hover:opacity-100"
                    title="刪除"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          {selected ? (
            <>
              <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2">
                <span className="flex-1 truncate font-mono text-[12px] text-zinc-400">
                  {selectedName}
                  {dirty ? ' *' : ''}
                </span>
                {!binaryNotice && (
                  <button onClick={save} disabled={!dirty || saving} className={primaryBtn}>
                    <Save size={12} />
                    {saving ? '儲存中…' : '儲存'}
                  </button>
                )}
                <button onClick={() => setConfirming(selected)} className={ghostBtn}>
                  <Trash2 size={12} />
                  刪除
                </button>
              </div>
              {binaryNotice ? (
                <EmptyState icon={<File size={16} />} title="無法預覽" hint={binaryNotice} />
              ) : (
                <textarea
                  value={content}
                  onChange={(e) => {
                    setContent(e.target.value)
                    setDirty(true)
                  }}
                  spellCheck={false}
                  className="flex-1 resize-none border-0 bg-transparent p-3 font-mono text-[12px] leading-relaxed text-zinc-200 outline-none"
                />
              )}
            </>
          ) : (
            <EmptyState icon={<File size={16} />} title="點左側檔案來查看或編輯" />
          )}
        </div>
      </div>

      {toast && (
        <div
          className={`absolute left-1/2 top-14 z-20 -translate-x-1/2 rounded-lg px-4 py-2 text-[12px] font-medium shadow-lg ${
            toast.ok ? 'bg-emerald-900/90 text-emerald-200' : 'bg-red-900/90 text-red-200'
          }`}
        >
          {toast.ok ? '✓' : '✕'} {toast.msg}
        </div>
      )}

      {confirming && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60">
          <div className="w-80 rounded-xl border border-white/[0.09] bg-[#16161a] p-4 shadow-2xl">
            <p className="mb-1 text-[13px] text-zinc-100">確定刪除?</p>
            <p className="mb-4 break-all font-mono text-[11px] text-zinc-500">{confirming.split('/').pop()}</p>
            <div className="flex gap-2">
              <button onClick={() => remove(confirming)} className="flex-1 rounded-lg bg-red-700 py-2 text-[12px] text-white hover:bg-red-600">
                確定刪除
              </button>
              <button onClick={() => setConfirming(null)} className="flex-1 rounded-lg border border-white/[0.09] py-2 text-[12px] text-zinc-300 hover:bg-white/[0.05]">
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  )
}
