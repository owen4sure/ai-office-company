import { createRequire } from 'node:module';
import { basename } from 'node:path';

// node-pptx-parser's package.json lists the "types" export condition after
// "require"/"import", which trips up TS's NodeNext resolution (it expects
// "types" first) and resolves the default export as non-constructable. The
// package is CJS under the hood regardless of which build is picked, so load
// it via createRequire and type the shape ourselves rather than fight the
// broken declaration merge.
const require = createRequire(import.meta.url);
interface SlideTextContent {
  readonly id: string | number;
  readonly text: string[];
}
interface PptxParserCtor {
  new (filePath: string): { extractText(): Promise<SlideTextContent[]> };
}
const PptxParser: PptxParserCtor = require('node-pptx-parser').default;

const PPT_EXTENSIONS = ['.pptx'];

export function isPptFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return PPT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** .ppt (old binary format) isn't supported — only modern .pptx. */
export async function pptToText(filePath: string): Promise<string> {
  const parser = new PptxParser(filePath);
  const slides = await parser.extractText();
  const body = slides
    .map((slide) => `## 投影片 ${slide.id}\n\n${slide.text.join('\n') || '_(無文字內容)_'}`)
    .join('\n\n');
  return `# ${basename(filePath)}(自動轉換供 AI 讀取,原始檔案仍在旁邊)\n\n${body}\n`;
}
