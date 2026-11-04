import mammoth from 'mammoth';
import { basename } from 'node:path';

const WORD_EXTENSIONS = ['.docx'];

export function isWordFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return WORD_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** .doc (old binary format) isn't supported by mammoth — only modern .docx. */
export async function wordToText(filePath: string): Promise<string> {
  const result = await mammoth.extractRawText({ path: filePath });
  return `# ${basename(filePath)}(自動轉換供 AI 讀取,原始檔案仍在旁邊)\n\n${result.value}\n`;
}
