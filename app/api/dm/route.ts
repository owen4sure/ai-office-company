import { NextRequest } from 'next/server'
import { runClaudeAgent } from '@/lib/claudeRunner'
import { AgentId, UploadedFile } from '@/types'
import { appendFileContext } from '@/lib/fileUtils'

export const maxDuration = 240  // Must exceed AGENT_TIMEOUT (180s) in claudeRunner.ts

export async function POST(req: NextRequest) {
  const { agentId, message: rawMessage, agentNames, summary, files, projectDir } = await req.json() as {
    agentId: AgentId
    message: string
    agentNames: Record<AgentId, string>
    summary?: string
    files?: UploadedFile[]
    projectDir?: string
  }

  if (!agentId || !rawMessage?.trim()) {
    return Response.json({ error: '缺少必要參數' }, { status: 400 })
  }

  const message = appendFileContext(rawMessage, files)

  const memoryInstruction = `\n\n⚠️ 記憶規則：如果老闆在這次對話中分享了任何個人資訊（名字、偏好、習慣、背景等），請在回覆後立即用 Edit 工具將這些資訊追加到你的 CLAUDE.md 檔案末尾，格式：\n## 老闆資訊（${new Date().toLocaleDateString('zh-TW')} 更新）\n- 資訊內容\n如果沒有新資訊則不用寫。`

  // If projectDir provided, spawn agent IN that dir so it can directly edit files
  const projectInstruction = projectDir
    ? `\n\n📁 你現在在專案目錄：${projectDir}\n你可以直接用 Read/Edit/Write 工具修改這裡的檔案。如果老闆要求修改（例如改顏色、改文字、加功能），**直接動手改**，改完回報「已修改：[檔案]」。修改後若是 Next.js/Vite 專案，記得跑 \`npm run build\` 確認沒壞。不要只是回答，要實際動手。`
    : ''

  const context = summary
    ? `任務上下文: ${summary}${projectInstruction}\n\n老闆的私訊: ${message}\n\n請直接用對話語氣回應，需要動手就直接動手。${memoryInstruction}`
    : `${projectInstruction}\n\n老闆的私訊: ${message}\n\n請直接用對話語氣回應，需要動手就直接動手。${memoryInstruction}`

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      try {
        // workDir = projectDir if given, else agent's own memory dir
        await runClaudeAgent(agentId, context, (chunk) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ chunk })}\n\n`))
        }, projectDir)
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`))
      } catch (err) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: String(err) })}\n\n`))
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  })
}
