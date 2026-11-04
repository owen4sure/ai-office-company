import { NextRequest } from 'next/server'
import { listProjects, loadProjectFromDir, projectProgress, countByStatus } from '@/lib/projectManager'

export const dynamic = 'force-dynamic'

/**
 * GET /api/project            → 列出所有專案（含進度摘要）
 * GET /api/project?dir=<path> → 讀單一專案的完整大腦
 */
export async function GET(req: NextRequest) {
  const dir = req.nextUrl.searchParams.get('dir')

  if (dir) {
    const project = await loadProjectFromDir(dir)
    if (!project) {
      return Response.json({ success: false, error: '找不到專案' }, { status: 404 })
    }
    return Response.json({ success: true, data: project })
  }

  const projects = await listProjects()
  const summaries = projects.map(p => ({
    id: p.id,
    productName: p.productName,
    projectDir: p.projectDir,
    status: p.status,
    progress: projectProgress(p),
    statusCounts: countByStatus(p),
    updatedAt: p.updatedAt,
  }))
  return Response.json({ success: true, data: summaries })
}
