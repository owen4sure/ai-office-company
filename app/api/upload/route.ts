import { NextRequest, NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs'
import { WORKSPACE } from '@/lib/claudeRunner'
import { UploadedFile } from '@/types'
import { isOfficeFile, tryConvertOfficeCompanion } from '@/lib/officeToText'

const UPLOADS_DIR = path.join(WORKSPACE, 'uploads')
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const MAX_FILES = 5

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const files = formData.getAll('files') as File[]

    if (files.length === 0) {
      return NextResponse.json({ error: '未選擇檔案' }, { status: 400 })
    }
    if (files.length > MAX_FILES) {
      return NextResponse.json({ error: `最多上傳 ${MAX_FILES} 個檔案` }, { status: 400 })
    }

    // Ensure uploads directory exists
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true })
    }

    const uploaded: UploadedFile[] = []

    for (const file of files) {
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: `檔案 ${file.name} 超過 10MB 上限` },
          { status: 400 }
        )
      }

      // Strip directory components first, then sanitize characters
      const baseName = path.basename(file.name)
      const safeName = baseName.replace(/[^a-zA-Z0-9._\-\u4e00-\u9fff]/g, '_')
      const filename = `${Date.now()}-${safeName}`
      const filePath = path.join(UPLOADS_DIR, filename)

      // Defense-in-depth: ensure resolved path is inside UPLOADS_DIR
      if (!path.resolve(filePath).startsWith(path.resolve(UPLOADS_DIR))) {
        return NextResponse.json({ error: '檔案名稱不合法' }, { status: 400 })
      }

      const buffer = Buffer.from(await file.arrayBuffer())
      fs.writeFileSync(filePath, buffer)

      uploaded.push({
        name: file.name,
        path: filePath,
        size: file.size,
        type: file.type || 'application/octet-stream',
      })

      // Office documents (Excel/Word/PowerPoint) are binary zip formats the
      // agent's Read tool can't parse — convert to a plain-text companion so
      // uploads are actually readable. Best-effort: a conversion failure
      // never blocks the upload. PDF/images/text already work natively.
      if (isOfficeFile(file.name)) {
        const companionPath = await tryConvertOfficeCompanion(filePath, file.name)
        if (companionPath) {
          uploaded.push({
            name: `${file.name}.md`,
            path: companionPath,
            size: fs.statSync(companionPath).size,
            type: 'text/markdown',
          })
        }
      }
    }

    return NextResponse.json({ files: uploaded })
  } catch (err) {
    console.error('Upload error:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '上傳失敗' },
      { status: 500 }
    )
  }
}
