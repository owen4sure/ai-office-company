'use client'
import { useState, useRef, useCallback } from 'react'
import { UploadedFile } from '@/types'

interface Props {
  onFilesChange: (files: UploadedFile[]) => void
  disabled?: boolean
  files: UploadedFile[]
  hideFileList?: boolean
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`
}

export default function FileUploadButton({ onFilesChange, disabled, files, hideFileList }: Props) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const uploadFiles = useCallback(async (fileList: FileList | File[]) => {
    setError(null)
    const items = Array.from(fileList)
    if (items.length === 0) return
    if (files.length + items.length > 5) {
      setError('最多 5 個檔案')
      return
    }

    setUploading(true)
    try {
      const formData = new FormData()
      for (const f of items) formData.append('files', f)

      const res = await fetch('/api/upload', { method: 'POST', body: formData })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error ?? '上傳失敗')
        return
      }

      if (!Array.isArray(data.files)) { setError('上傳回應格式錯誤'); return }
      onFilesChange([...files, ...data.files])
    } catch {
      setError('上傳失敗，請稍後再試')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }, [files, onFilesChange])

  const removeFile = useCallback((index: number) => {
    onFilesChange(files.filter((_, i) => i !== index))
  }, [files, onFilesChange])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    if (disabled || uploading) return
    const items = e.dataTransfer.files
    if (items.length > 0) uploadFiles(items)
  }, [disabled, uploading, uploadFiles])

  return (
    <div
      onDragOver={e => { e.preventDefault(); e.stopPropagation() }}
      onDrop={handleDrop}
    >
      {/*
        Label wrapping input — clicking the label natively triggers the file input
        without needing JS .click(). Works in all browsers including mobile/responsive mode.
        Input hidden via CSS-Tricks "smart file input" pattern (0.1px, not 0 or display:none).
      */}
      <label
        className={`inline-flex items-center justify-center p-2 rounded transition-colors ${
          disabled || uploading
            ? 'opacity-40 cursor-default'
            : 'text-gray-500 hover:text-gray-300 hover:bg-gray-700/50 cursor-pointer'
        }`}
        title="上傳檔案"
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          disabled={disabled || uploading}
          onChange={e => { if (e.target.files) uploadFiles(e.target.files) }}
          style={{
            width: '0.1px',
            height: '0.1px',
            opacity: 0,
            overflow: 'hidden',
            position: 'absolute',
            zIndex: -1,
          }}
        />
        {uploading ? (
          <span className="animate-spin inline-block w-4 h-4 border-2 border-gray-500 border-t-transparent rounded-full" />
        ) : (
          <span className="text-base pointer-events-none">📎</span>
        )}
      </label>

      {error && (
        <div className="text-xs text-red-400 mt-1">{error}</div>
      )}

      {files.length > 0 && !hideFileList && (
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          {files.map((f, i) => (
            <div
              key={f.path}
              className="flex items-center gap-1 bg-gray-700/60 text-gray-300 text-xs px-2 py-1 rounded-lg border border-gray-600/50"
            >
              <span className="truncate max-w-[120px]">{f.name}</span>
              <span className="text-gray-500 shrink-0">({formatSize(f.size)})</span>
              <button
                onClick={() => removeFile(i)}
                className="text-gray-500 hover:text-red-400 ml-0.5 transition-colors"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
