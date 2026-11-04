import { NextRequest } from 'next/server'
import path from 'path'
import fs from 'fs'
import os from 'os'

const WORKSPACE = path.join(os.homedir(), '.ai-office-workspace')
const AI_OFFICE_HOME = path.join(os.homedir(), '.ai-office')

const ALLOWED_PREFIXES = [
  WORKSPACE,
  AI_OFFICE_HOME, // engine data dir: uploaded inbox files, project workdirs, memory wiki
  path.join(os.homedir(), 'Documents'),
  path.join(os.homedir(), 'Desktop'),
]

// Binary formats: reading as utf-8 would show garbage, and writing back a
// "cleaned up" version of that garbage would corrupt the file. View/delete
// only — never text-edit these through this API.
const BINARY_EXTENSIONS = new Set([
  '.xlsx', '.xlsm', '.xls', '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp',
  '.zip', '.docx', '.pptx', '.doc', '.ppt', '.ico', '.woff', '.woff2', '.ttf',
  '.db', '.sqlite', '.mp3', '.mp4', '.mov',
])

function isBinaryPath(p: string): boolean {
  return BINARY_EXTENSIONS.has(path.extname(p).toLowerCase())
}

function resolvePath(p: string): string {
  return path.resolve(p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p)
}

function validatePath(p: string): boolean {
  const resolved = resolvePath(p)
  // Boundary-safe: a bare startsWith would let "~/Documents-evil" pass the
  // "~/Documents" prefix. Require an exact match or a real separator boundary.
  return ALLOWED_PREFIXES.some(
    prefix => resolved === prefix || resolved.startsWith(prefix + path.sep),
  )
}

// A resolved path that IS one of the allowed roots themselves (not something
// inside it) — deleting these would wipe the whole workspace/engine data dir.
function isProtectedRoot(resolved: string): boolean {
  return ALLOWED_PREFIXES.some(prefix => resolved === prefix) || path.basename(resolved) === 'office.db'
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const action = searchParams.get('action')
  const filePath = searchParams.get('path') ?? ''

  if (action === 'list') {
    const resolved = filePath ? resolvePath(filePath) : WORKSPACE
    if (!validatePath(resolved)) {
      return Response.json({ error: 'Path not allowed' }, { status: 403 })
    }
    if (!fs.existsSync(resolved)) {
      return Response.json({ files: [] })
    }
    try {
      const entries = fs.readdirSync(resolved, { withFileTypes: true })
      const files = entries
        .filter(e => !e.name.startsWith('.') || e.name === '.ai-office-workspace' || e.name === '.ai-office')
        .map(e => {
          const fullPath = path.join(resolved, e.name)
          const stat = fs.statSync(fullPath)
          return {
            name: e.name,
            path: fullPath,
            displayPath: fullPath.replace(os.homedir(), '~'),
            isDir: e.isDirectory(),
            isBinary: !e.isDirectory() && isBinaryPath(fullPath),
            size: stat.size,
            modified: stat.mtimeMs,
          }
        })
        .sort((a, b) => {
          if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
          return a.name.localeCompare(b.name)
        })
      return Response.json({ files })
    } catch {
      return Response.json({ files: [] })
    }
  }

  if (action === 'read') {
    if (!filePath || !validatePath(filePath)) {
      return Response.json({ error: 'Path not allowed' }, { status: 403 })
    }
    const resolved = resolvePath(filePath)
    if (!fs.existsSync(resolved)) {
      return Response.json({ error: 'File not found' }, { status: 404 })
    }
    if (isBinaryPath(resolved)) {
      return Response.json({ binary: true, size: fs.statSync(resolved).size })
    }
    try {
      const content = fs.readFileSync(resolved, 'utf-8')
      return Response.json({ content })
    } catch {
      return Response.json({ error: 'Cannot read file' }, { status: 500 })
    }
  }

  return Response.json({ error: 'Unknown action' }, { status: 400 })
}

export async function PUT(req: NextRequest) {
  const { path: filePath, content } = await req.json() as { path: string; content: string }

  if (!filePath || !validatePath(filePath)) {
    return Response.json({ error: 'Path not allowed' }, { status: 403 })
  }
  if (isBinaryPath(filePath)) {
    return Response.json({ error: 'Binary files cannot be text-edited' }, { status: 400 })
  }

  const resolved = resolvePath(filePath)
  try {
    fs.mkdirSync(path.dirname(resolved), { recursive: true })
    fs.writeFileSync(resolved, content, 'utf-8')
    return Response.json({ ok: true })
  } catch {
    return Response.json({ error: 'Cannot write file' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const filePath = searchParams.get('path') ?? ''

  if (!filePath || !validatePath(filePath)) {
    return Response.json({ error: 'Path not allowed' }, { status: 403 })
  }

  const resolved = resolvePath(filePath)
  if (isProtectedRoot(resolved)) {
    return Response.json({ error: '這是系統資料夾/資料庫,不能刪除' }, { status: 403 })
  }
  if (!fs.existsSync(resolved)) {
    return Response.json({ error: 'File not found' }, { status: 404 })
  }

  try {
    const stat = fs.statSync(resolved)
    if (stat.isDirectory()) {
      fs.rmSync(resolved, { recursive: true })
    } else {
      fs.unlinkSync(resolved)
    }
    return Response.json({ ok: true })
  } catch {
    return Response.json({ error: 'Cannot delete' }, { status: 500 })
  }
}
