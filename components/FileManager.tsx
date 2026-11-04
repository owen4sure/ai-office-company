'use client'
import { useState, useEffect, useCallback, useRef } from 'react'

interface FileEntry {
  name: string
  path: string
  displayPath: string
  isDir: boolean
  size: number
  modified: number
}

interface Props {
  onClose: () => void
}

const WORKSPACE_ROOT = '~/.ai-office-workspace'

export default function FileManager({ onClose }: Props) {
  const [tree, setTree] = useState<FileEntry[]>([])
  const [currentDir, setCurrentDir] = useState(WORKSPACE_ROOT)
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [isDirty, setIsDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const showToast = useCallback((msg: string, ok = true) => {
    setToast({ msg, ok })
    setTimeout(() => setToast(null), 2500)
  }, [])

  const loadDir = useCallback(async (dirPath: string) => {
    setLoading(true)
    try {
      const res = await fetch(`/api/files?action=list&path=${encodeURIComponent(dirPath)}`)
      const data = await res.json()
      if (data.error) showToast(`載入失敗: ${data.error}`, false)
      else if (data.files) setTree(data.files)
    } catch { showToast('無法連線到檔案 API', false) } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    loadDir(currentDir)
    pollRef.current = setInterval(() => loadDir(currentDir), 5000)
    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [currentDir, loadDir])

  const openFile = async (filePath: string) => {
    if (isDirty) {
      if (!confirm('有未儲存的變更，確定放棄？')) return
    }
    try {
      const res = await fetch(`/api/files?action=read&path=${encodeURIComponent(filePath)}`)
      const data = await res.json()
      if (data.error) { showToast(`無法讀取: ${data.error}`, false); return }
      if (data.content !== undefined) {
        setContent(data.content)
        setSelectedFile(filePath)
        setIsDirty(false)
      }
    } catch { showToast('讀取失敗', false) }
  }

  const saveFile = async () => {
    if (!selectedFile || !isDirty) return
    setSaving(true)
    try {
      const res = await fetch('/api/files', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: selectedFile, content }),
      })
      const data = await res.json()
      if (data.ok) { setIsDirty(false); showToast('已儲存') }
      else showToast(`儲存失敗: ${data.error}`, false)
    } catch { showToast('儲存失敗', false) } finally {
      setSaving(false)
    }
  }

  const deleteFile = async (filePath: string) => {
    try {
      const res = await fetch(`/api/files?path=${encodeURIComponent(filePath)}`, { method: 'DELETE' })
      const data = await res.json()
      if (!data.ok) { showToast(`刪除失敗: ${data.error}`, false); setDeleteConfirm(null); return }
      if (selectedFile === filePath) { setSelectedFile(null); setContent(''); setIsDirty(false) }
      setDeleteConfirm(null)
      showToast('已刪除')
      loadDir(currentDir)
    } catch { showToast('刪除失敗', false); setDeleteConfirm(null) }
  }

  // Build breadcrumbs from currentDir
  const parts = currentDir.replace(/^~\//, '').split('/').filter(Boolean)
  const breadcrumbs = [{ label: '~', path: '~' }, ...parts.map((p, i) => ({
    label: p,
    path: '~/' + parts.slice(0, i + 1).join('/'),
  }))]

  const selectedFileName = selectedFile ? selectedFile.split('/').pop() : null

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Drawer */}
      <div className="w-[90vw] max-w-4xl bg-gray-950 border-l border-gray-700 flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-700 shrink-0">
          <span className="text-lg">📁</span>
          <span className="font-semibold text-white">工作區檔案</span>
          <button
            onClick={() => loadDir(currentDir)}
            className="ml-2 text-xs text-gray-400 hover:text-white px-2 py-1 rounded border border-gray-700 hover:border-gray-500 transition-colors"
          >
            🔄 重新整理
          </button>
          <button
            onClick={onClose}
            className="ml-auto text-gray-500 hover:text-white text-xl leading-none px-1"
          >
            ✕
          </button>
        </div>

        {/* Breadcrumbs */}
        <div className="flex items-center gap-1 px-4 py-2 border-b border-gray-800 text-xs text-gray-400 shrink-0">
          {breadcrumbs.map((b, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <span className="text-gray-600">/</span>}
              <button
                onClick={() => setCurrentDir(b.path)}
                className="hover:text-white transition-colors"
              >
                {b.label}
              </button>
            </span>
          ))}
        </div>

        {/* Main content */}
        <div className="flex-1 flex min-h-0">
          {/* Tree panel */}
          <div className="w-56 border-r border-gray-700 overflow-y-auto shrink-0">
            {loading && tree.length === 0 && (
              <div className="text-center text-gray-600 text-xs py-4">載入中...</div>
            )}
            {tree.map((entry) => (
              <div
                key={entry.path}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer hover:bg-gray-800 transition-colors group ${
                  selectedFile === entry.path ? 'bg-blue-900/30 text-blue-300' : 'text-gray-300'
                }`}
                onClick={() => {
                  if (entry.isDir) {
                    // Use displayPath (~/...) for consistent breadcrumb navigation
                    setCurrentDir(entry.displayPath || entry.path)
                  } else {
                    openFile(entry.path)
                  }
                }}
              >
                <span className="shrink-0">{entry.isDir ? '📂' : '📄'}</span>
                <span className="flex-1 truncate">{entry.name}</span>
                {!entry.isDir && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setDeleteConfirm(entry.path) }}
                    className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-400 text-xs leading-none px-0.5"
                    title="刪除"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Editor panel */}
          <div className="flex-1 flex flex-col min-w-0">
            {selectedFile ? (
              <>
                <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-800 shrink-0">
                  <span className="text-xs text-gray-400 font-mono truncate flex-1">
                    {selectedFileName}{isDirty ? ' *' : ''}
                  </span>
                  <button
                    onClick={saveFile}
                    disabled={!isDirty || saving}
                    className="text-xs bg-blue-700 hover:bg-blue-600 disabled:opacity-40 text-white px-2.5 py-1 rounded transition-colors"
                  >
                    {saving ? '儲存中...' : '💾 儲存'}
                  </button>
                  <button
                    onClick={() => setDeleteConfirm(selectedFile)}
                    className="text-xs bg-red-900/40 hover:bg-red-800/60 text-red-400 px-2.5 py-1 rounded transition-colors border border-red-800/40"
                  >
                    🗑 刪除
                  </button>
                </div>
                <textarea
                  className="flex-1 bg-gray-900 text-gray-200 text-xs font-mono p-3 resize-none outline-none border-0 leading-relaxed"
                  value={content}
                  onChange={(e) => { setContent(e.target.value); setIsDirty(true) }}
                  spellCheck={false}
                />
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-gray-600 text-xs">
                點擊左側檔案來編輯
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Toast notification */}
      {toast && (
        <div className={`absolute top-14 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-lg text-xs font-medium shadow-lg transition-all ${
          toast.ok ? 'bg-green-800 text-green-200 border border-green-700' : 'bg-red-900 text-red-200 border border-red-700'
        }`}>
          {toast.ok ? '✓' : '✕'} {toast.msg}
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteConfirm && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-4 w-80 shadow-2xl">
            <div className="text-sm text-white mb-1">確定刪除？</div>
            <div className="text-xs text-gray-400 mb-4 font-mono break-all">{deleteConfirm.split('/').pop()}</div>
            <div className="flex gap-2">
              <button
                onClick={() => deleteFile(deleteConfirm)}
                className="flex-1 bg-red-700 hover:bg-red-600 text-white text-xs py-2 rounded-lg"
              >
                確定刪除
              </button>
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 bg-gray-700 hover:bg-gray-600 text-gray-300 text-xs py-2 rounded-lg"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
