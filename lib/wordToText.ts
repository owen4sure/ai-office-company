import mammoth from 'mammoth'

export const WORD_EXTENSIONS = ['.docx'] as const

export function isWordFile(filename: string): boolean {
  const lower = filename.toLowerCase()
  return WORD_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

/** .doc (old binary format) isn't supported by mammoth — only modern .docx. */
export async function wordToText(filePath: string): Promise<string> {
  const result = await mammoth.extractRawText({ path: filePath })
  const name = filePath.split('/').pop()
  return `# ${name}(自動轉換供 AI 讀取,原始檔案仍在旁邊)\n\n${result.value}\n`
}
