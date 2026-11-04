import { UploadedFile } from '@/types'

/**
 * Append file context to a message so the agent knows which files are available.
 * All three API routes (run, dm, personal) use this to avoid duplication.
 */
export function appendFileContext(text: string, files?: UploadedFile[]): string {
  if (!files || files.length === 0) return text

  const fileList = files
    .map(f => `- ${f.name} (${formatSize(f.size)}): ${f.path}`)
    .join('\n')

  return `${text}\n\n📎 附件（已存於磁碟，用 Read 工具讀取）：\n${fileList}`
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`
}
