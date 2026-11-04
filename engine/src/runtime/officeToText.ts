import { writeFileSync } from 'node:fs';
import { isExcelFile, excelToMarkdown } from './excelToText.js';
import { isWordFile, wordToText } from './wordToText.js';
import { isPptFile, pptToText } from './pptToText.js';

/**
 * Office documents (Excel/Word/PowerPoint) are binary zip formats — an
 * agent's Read tool sees garbage, not content. This converts any of them to
 * a `<name>.md` plain-text companion next to the original so uploads are
 * actually readable, regardless of which office format arrives.
 * PDF, images, and plain text already work natively via Read — no conversion.
 * Mirrors lib/officeToText.ts on the Next.js side (separate npm project).
 */
export function isOfficeFile(filename: string): boolean {
  return isExcelFile(filename) || isWordFile(filename) || isPptFile(filename);
}

async function convert(filePath: string, filename: string): Promise<string> {
  if (isExcelFile(filename)) return excelToMarkdown(filePath);
  if (isWordFile(filename)) return wordToText(filePath);
  if (isPptFile(filename)) return pptToText(filePath);
  throw new Error(`unsupported office format: ${filename}`);
}

/** Best-effort: returns null (never throws) so a bad/corrupt file doesn't
 *  block the upload it came from. */
export async function tryConvertOfficeCompanion(filePath: string, filename: string): Promise<string | null> {
  try {
    const text = await convert(filePath, filename);
    const companionPath = `${filePath}.md`;
    writeFileSync(companionPath, text, 'utf-8');
    return companionPath;
  } catch (err) {
    console.error('[officeToText] conversion failed for', filePath, err instanceof Error ? err.message : err);
    return null;
  }
}
