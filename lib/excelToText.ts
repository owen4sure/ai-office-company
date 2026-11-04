import ExcelJS from 'exceljs'

/** File extensions that need conversion before an agent's Read tool can make
 *  sense of them (they're binary zip formats, not plain text). */
export const EXCEL_EXTENSIONS = ['.xlsx', '.xlsm', '.xls'] as const

export function isExcelFile(filename: string): boolean {
  const lower = filename.toLowerCase()
  return EXCEL_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

const MAX_ROWS_PER_SHEET = 500
const MAX_COLS = 40

/** Render every sheet as a Markdown table so an LLM (or a human opening the
 *  .md companion file) can read the data directly — no spreadsheet app needed. */
export async function excelToMarkdown(filePath: string): Promise<string> {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(filePath)

  const sections: string[] = []
  workbook.eachSheet((sheet) => {
    const rows: string[][] = []
    let rowCount = 0
    sheet.eachRow({ includeEmpty: false }, (row) => {
      if (rowCount >= MAX_ROWS_PER_SHEET) return
      const cells: string[] = []
      for (let c = 1; c <= Math.min(row.cellCount, MAX_COLS); c++) {
        const cell = row.getCell(c)
        const value = cell.value
        cells.push(value === null || value === undefined ? '' : String(value).replace(/\|/g, '\\|').replace(/\n/g, ' '))
      }
      rows.push(cells)
      rowCount++
    })

    if (rows.length === 0) {
      sections.push(`## ${sheet.name}\n\n_(空白工作表)_`)
      return
    }
    const width = Math.max(...rows.map((r) => r.length))
    const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? '')
    const header = pad(rows[0] ?? [])
    const body = rows.slice(1)
    const truncated = sheet.rowCount > MAX_ROWS_PER_SHEET
    const table = [
      `| ${header.join(' | ')} |`,
      `| ${header.map(() => '---').join(' | ')} |`,
      ...body.map((r) => `| ${pad(r).join(' | ')} |`),
    ].join('\n')
    sections.push(
      `## ${sheet.name}${truncated ? `(僅顯示前 ${MAX_ROWS_PER_SHEET} 列)` : ''}\n\n${table}`,
    )
  })

  return `# ${filePath.split('/').pop()}(自動轉換供 AI 讀取,原始檔案仍在旁邊)\n\n${sections.join('\n\n')}\n`
}
