import { execFile } from 'child_process'
import path from 'path'
import os from 'os'

const ALLOWED_PREFIXES = [
  path.join(os.homedir(), '.ai-office-workspace'),
  path.join(os.homedir(), '.ai-office'), // engine data dir — includes the memory wiki
  path.join(os.homedir(), 'Documents'),
  path.join(os.homedir(), 'Desktop'),
]

function resolvePath(p: string): string {
  return path.resolve(p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p)
}

// Boundary-safe: a bare startsWith would let "~/Documents-evil" pass the
// "~/Documents" prefix. Require an exact match or a real path-separator boundary.
function isUnderAllowed(resolved: string): boolean {
  return ALLOWED_PREFIXES.some(
    prefix => resolved === prefix || resolved.startsWith(prefix + path.sep),
  )
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const dirPath = searchParams.get('path')
  if (!dirPath) return Response.json({ error: 'no path' }, { status: 400 })

  const resolved = resolvePath(dirPath)
  if (!isUnderAllowed(resolved)) {
    return Response.json({ error: 'Path not allowed' }, { status: 403 })
  }

  // execFile (not exec) — path passed as argument, not interpolated into shell string
  execFile('open', [resolved])
  return Response.json({ ok: true })
}
