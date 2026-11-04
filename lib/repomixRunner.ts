import { exec } from 'child_process'
import { promisify } from 'util'
import path from 'path'
import fs from 'fs'

const execAsync = promisify(exec)

const IGNORE_PATTERNS = [
  'node_modules', '.next', 'dist', 'build', '.git', '.turbo', 'coverage',
  '*.lock', '*.log', '*.png', '*.jpg', '*.jpeg', '*.gif', '*.svg', '*.ico',
  '*.woff', '*.woff2', '*.ttf', '*.eot', '*.mp4', '*.mov', '*.zip',
].join(',')

/**
 * Pack a project directory into a compact AI-friendly XML string using repomix.
 * Falls back to manual reading if repomix is unavailable.
 *
 * @param dir       Project directory to pack
 * @param compress  Use Tree-sitter to extract code structure (smaller, loses implementation detail)
 * @param maxChars  Max characters to return (roughly 1 char ≈ 0.25 tokens)
 */
export async function packProject(
  dir: string,
  { compress = false, maxChars = 15000 }: { compress?: boolean; maxChars?: number } = {}
): Promise<string> {
  if (!fs.existsSync(dir)) return ''

  const flags = [
    '--stdout',
    '--quiet',
    '--style xml',
    '--no-file-summary',
    '--remove-empty-lines',
    `--ignore "${IGNORE_PATTERNS}"`,
    compress ? '--compress' : '--remove-comments',
  ].join(' ')

  try {
    const { stdout } = await execAsync(
      `npx repomix ${flags} "${dir}"`,
      { timeout: 90000, maxBuffer: 20 * 1024 * 1024 }
    )
    const trimmed = stdout.trim()
    if (!trimmed) throw new Error('empty output')

    // If output is within limit, return as-is
    if (trimmed.length <= maxChars) return trimmed

    // Truncate but keep valid XML structure header
    return trimmed.slice(0, maxChars) + '\n<!-- [repomix output truncated] -->'
  } catch {
    // Fallback: manual file reading
    return readFilesManually(dir, maxChars)
  }
}

/**
 * Get just the directory structure using repomix (no file contents).
 * Very cheap — useful for Manager/Designer to understand project layout.
 */
export async function getProjectStructure(dir: string): Promise<string> {
  if (!fs.existsSync(dir)) return ''
  try {
    const { stdout } = await execAsync(
      `npx repomix --stdout --quiet --style plain --no-files --no-file-summary "${dir}"`,
      { timeout: 30000, maxBuffer: 1024 * 1024 }
    )
    return stdout.trim().slice(0, 3000)
  } catch {
    return `專案路徑: ${dir}`
  }
}

function readFilesManually(dir: string, maxChars: number): string {
  const ALLOWED_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.json', '.css', '.md', '.html', '.py', '.env.example'])
  const IGNORE_DIRS = new Set(['node_modules', '.next', 'dist', 'build', '.git', 'coverage'])

  const files: string[] = []
  function scan(d: string, depth = 0) {
    if (depth > 5) return
    for (const f of fs.readdirSync(d)) {
      if (IGNORE_DIRS.has(f)) continue
      const full = path.join(d, f)
      const stat = fs.statSync(full)
      if (stat.isDirectory()) scan(full, depth + 1)
      else if (ALLOWED_EXTS.has(path.extname(f))) files.push(full)
    }
  }

  try { scan(dir) } catch { return '' }

  let result = `<repository>\n<directory_structure>\n`
  let chars = result.length

  for (const f of files.slice(0, 50)) {
    const rel = path.relative(dir, f)
    try {
      const content = fs.readFileSync(f, 'utf-8').slice(0, 1200)
      const block = `<file path="${rel}">\n${content}\n</file>\n`
      if (chars + block.length > maxChars) {
        result += `<!-- [truncated, ${files.length - files.indexOf(f)} more files] -->\n`
        break
      }
      result += block
      chars += block.length
    } catch { /* skip unreadable */ }
  }

  return result + '</directory_structure>\n</repository>'
}
