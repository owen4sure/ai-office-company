import PptxParser from 'node-pptx-parser'

export const PPT_EXTENSIONS = ['.pptx'] as const

export function isPptFile(filename: string): boolean {
  const lower = filename.toLowerCase()
  return PPT_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

/** .ppt (old binary format) isn't supported — only modern .pptx. */
export async function pptToText(filePath: string): Promise<string> {
  const parser = new PptxParser(filePath)
  const slides = await parser.extractText()
  const name = filePath.split('/').pop()
  const body = slides
    .map((slide) => `## 投影片 ${slide.id}\n\n${slide.text.join('\n') || '_(無文字內容)_'}`)
    .join('\n\n')
  return `# ${name}(自動轉換供 AI 讀取,原始檔案仍在旁邊)\n\n${body}\n`
}
