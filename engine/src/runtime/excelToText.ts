import ExcelJS from 'exceljs';
import { basename } from 'node:path';

/**
 * Mirrors lib/excelToText.ts on the Next.js side — the engine is a separate
 * npm project so it can't import across the app/engine boundary. Converts an
 * uploaded Excel file to a `<name>.md` companion so the agent's Read tool
 * (which only sees text) can actually make sense of the data. Best-effort:
 * never throws, so a bad file doesn't block the upload it came from.
 */
const EXCEL_EXTENSIONS = ['.xlsx', '.xlsm', '.xls'];
const MAX_ROWS_PER_SHEET = 500;
const MAX_COLS = 40;

export function isExcelFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return EXCEL_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export async function excelToMarkdown(filePath: string): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const sections: string[] = [];
  workbook.eachSheet((sheet) => {
    const rows: string[][] = [];
    let rowCount = 0;
    sheet.eachRow({ includeEmpty: false }, (row) => {
      if (rowCount >= MAX_ROWS_PER_SHEET) return;
      const cells: string[] = [];
      for (let c = 1; c <= Math.min(row.cellCount, MAX_COLS); c++) {
        const value = row.getCell(c).value;
        cells.push(
          value === null || value === undefined ? '' : String(value).replace(/\|/g, '\\|').replace(/\n/g, ' '),
        );
      }
      rows.push(cells);
      rowCount++;
    });

    if (rows.length === 0) {
      sections.push(`## ${sheet.name}\n\n_(空白工作表)_`);
      return;
    }
    const width = Math.max(...rows.map((r) => r.length));
    const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? '');
    const header = pad(rows[0] ?? []);
    const body = rows.slice(1);
    const truncated = sheet.rowCount > MAX_ROWS_PER_SHEET;
    const table = [
      `| ${header.join(' | ')} |`,
      `| ${header.map(() => '---').join(' | ')} |`,
      ...body.map((r) => `| ${pad(r).join(' | ')} |`),
    ].join('\n');
    sections.push(`## ${sheet.name}${truncated ? `(僅顯示前 ${MAX_ROWS_PER_SHEET} 列)` : ''}\n\n${table}`);
  });

  return `# ${basename(filePath)}(自動轉換供 AI 讀取,原始檔案仍在旁邊)\n\n${sections.join('\n\n')}\n`;
}
