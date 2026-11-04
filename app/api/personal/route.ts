import { NextRequest, NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs'
import { spawn } from 'child_process'
import { WORKSPACE } from '@/lib/claudeRunner'
import { UploadedFile } from '@/types'
import { appendFileContext } from '@/lib/fileUtils'

export const maxDuration = 60  // 30s agent timeout + buffer

const PERSONAL_DIR = path.join(WORKSPACE, 'personal')
const DATA_DIR = path.join(PERSONAL_DIR, 'data')

// Map keywords to relevant category files to load
function detectCategories(message: string): string[] {
  const msg = message.toLowerCase()
  const cats: string[] = []
  if (/人|朋友|同事|老婆|男友|女友|家人|媽|爸|他|她|名字|認識/.test(msg)) cats.push('people')
  if (/時間|日期|幾號|幾點|行程|會議|約|明天|後天|下週|月|年|活動/.test(msg)) cats.push('events')
  if (/記住|提醒|別忘|待辦|要做|要買|要去|記得/.test(msg)) cats.push('reminders')
  if (/任務|工作|計劃|目標|進度/.test(msg)) cats.push('tasks')
  if (cats.length === 0) cats.push('notes') // default
  return [...new Set(cats)]
}

function loadCategories(cats: string[]): string {
  return cats.map(cat => {
    const file = path.join(DATA_DIR, `${cat}.md`)
    if (!fs.existsSync(file)) return ''
    const content = fs.readFileSync(file, 'utf-8').trim()
    return content ? `### ${cat}\n${content}` : ''
  }).filter(Boolean).join('\n\n')
}

/** Check if message wants to save/remember something */
function needsSave(msg: string): boolean {
  return /記住|記一下|幫我記|提醒我|加到待辦|要做|要買|別忘|記得/.test(msg)
}

async function runPersonalAgent(message: string, dataContext: string): Promise<string> {
  const memoryPath = path.join(PERSONAL_DIR, 'CLAUDE.md')
  const memory = fs.existsSync(memoryPath) ? fs.readFileSync(memoryPath, 'utf-8') : ''

  const wantsSave = needsSave(message)
  const today = new Date().toISOString().split('T')[0]

  // Only include save rules when user explicitly asks to remember/save
  const saveInstruction = wantsSave
    ? `\n\n⚠️ 儲存規則：
儲存位置：${DATA_DIR}/{類別}.md
格式：- [YYYY-MM-DD] 內容（有日期）或 - 內容（無日期）
分類：people/events/reminders/tasks/notes.md
今天：${today}。已有相同資訊則更新。`
    : `\n\n⚠️ 不要存檔，直接回覆。如果用戶沒明確說要記，不要寫入任何檔案。`

  let task: string
  if (memory) {
    const dataSection = dataContext ? `\n\n## 相關資料\n${dataContext}` : ''
    task = `你是私人助理，簡短直接回覆（1-3句）。${saveInstruction}${dataSection}\n\n用戶：${message}`
  } else {
    task = `你是私人助理，簡短直接回覆（1-3句）。${saveInstruction}\n\n用戶：${message}`
  }

  const maxTurns = wantsSave ? '3' : '1'

  return new Promise((resolve, reject) => {
    const env = { ...process.env }
    delete env.CLAUDECODE
    // Don't hand app secrets to the assistant subprocess (it can run tools).
    delete env.GEMINI_API_KEY
    delete env.GEMINI_API_KEYS
    delete env.AI_OFFICE_TG_TOKEN
    delete env.AI_OFFICE_TG_CHAT
    delete env.AI_OFFICE_SECRET
    delete env.OPENAI_COMPAT_API_KEY
    delete env.OPENAI_COMPAT_BASE_URL
    const proc = spawn('claude', [
      '-p', task,
      '--model', 'claude-haiku-4-5-20251001',
      '--max-turns', maxTurns,
      '--dangerously-skip-permissions',
    ], {
      cwd: PERSONAL_DIR,
      env,
    })

    // Timeout: 25s for Q&A, 35s for save operations (CLI startup ~5-10s)
    const timeoutMs = wantsSave ? 35_000 : 25_000
    const timeout = setTimeout(() => {
      proc.kill('SIGTERM')
      if (output.trim()) resolve(output.trim())
      else reject(new Error(`波波回覆超時（${Math.round(timeoutMs / 1000)}秒）`))
    }, timeoutMs)

    let output = ''
    proc.stdout.on('data', (d: Buffer) => { output += d.toString() })
    proc.on('close', (code: number | null) => {
      clearTimeout(timeout)
      if (output.trim()) resolve(output.trim())
      else reject(new Error(`Personal agent exited ${code} with no output`))
    })
    proc.on('error', (err: Error) => {
      clearTimeout(timeout)
      reject(err)
    })
  })
}


/** Auto-remove lines in events.md whose date has already passed */
function removeExpiredEvents(): void {
  const eventsFile = path.join(DATA_DIR, 'events.md')
  if (!fs.existsSync(eventsFile)) return
  const content = fs.readFileSync(eventsFile, 'utf-8')
  const today = new Date().toISOString().split('T')[0]
  const lines = content.split('\n')
  const filtered = lines.filter(line => {
    const m = line.match(/\[(\d{4}-\d{2}-\d{2})\]/)
    // Keep lines with no date, or whose date >= today
    return !m || m[1] >= today
  })
  if (filtered.length < lines.length) {
    fs.writeFileSync(eventsFile, filtered.join('\n'), 'utf-8')
  }
}

export async function POST(req: NextRequest) {
  try {
    const { message: rawMessage, files } = await req.json() as { message: string; files?: UploadedFile[] }
    if (!rawMessage?.trim()) {
      return NextResponse.json({ error: '請輸入內容' }, { status: 400 })
    }

    const message = appendFileContext(rawMessage.trim(), files)

    // Detect relevant categories and load only those files
    const cats = detectCategories(rawMessage)
    const dataContext = loadCategories(cats)

    const response = await runPersonalAgent(message, dataContext)
    // Auto-remove past events fire-and-forget (non-blocking)
    try { removeExpiredEvents() } catch { /* non-critical */ }
    return NextResponse.json({ response, categories: cats })
  } catch (err) {
    console.error('Personal agent error:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : '發生錯誤' }, { status: 500 })
  }
}
