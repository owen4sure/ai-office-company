import { ProjectSpec, Milestone, SubTask } from '@/types'

/**
 * 里程碑拆解 prompt：把單一里程碑拆成要派給哪些員工的 SubTask[]。
 * 回傳純 JSON { tasks: SubTask[] }。
 *
 * 關鍵：明確要求員工「在既有 projectDir 的代碼上疊加」，先 Read 既有檔案，
 * 不要重建專案、不要覆蓋前面里程碑的成果。
 */
export function buildMilestoneDecompositionPrompt(
  project: ProjectSpec,
  milestone: Milestone,
): string {
  const doneMilestones = project.milestones
    .filter(m => m.status === 'done')
    .map(m => `- ${m.title}`)
    .join('\n') || '（無，這是第一個里程碑）'

  return `你是 AI Office 主管 Alex。現在要把「一個里程碑」拆成具體的員工任務（純 JSON 回覆）。

# 專案：${project.productName}
工作目錄：${project.projectDir}

# 技術架構（員工要遵守）
${project.architecture}

# 已完成的里程碑（這些成果已經在 ${project.projectDir} 裡，不要重做、不要覆蓋）
${doneMilestones}

# 本次要做的里程碑
**${milestone.title}**
${milestone.description}

驗收標準：
${milestone.acceptanceCriteria.map(c => `- ${c}`).join('\n')}

# 輸出格式（純 JSON，不要 code fence、不要其他文字）
{
  "tasks": [
    { "agent": "coder", "task": "具體指令：在 <projectDir> 既有代碼上實作 XXX，先 Read 相關檔案再改", "priority": 1 }
  ]
}

# 拆解原則
1. **agent 只能用**：designer, coder, qa, uxTester, researcher, devops, writer
2. **每個 task 必須明確要求「在既有專案上疊加」** — 員工要先 Read 既有檔案，理解現狀，再增量修改，禁止 \`create-next-app\` 重建（第一個里程碑「專案骨架」除外）。
3. **依里程碑性質選人**：
   - 有 UI → designer（設計）+ coder（實作）
   - 純後端/邏輯/資料模型 → coder
   - 寫了代碼 → 一定加 qa（priority 比 coder 高 1）
   - 有完整 UI 流程要驗 → 加 uxTester（priority 在 qa 後）
   - 要部署 → devops（最後）
   - 整合陌生 API → researcher（在 coder 前）
4. **最多 4 個 task**（一個里程碑不該太雜；太雜代表里程碑顆粒度有問題）。
5. **task 內容針對該角色**，不要複製里程碑原文。

現在請輸出 JSON。`
}

/** 解析里程碑拆解 JSON，失敗時回退到合理預設（coder + qa） */
export function parseMilestoneTasks(raw: string, fallbackTask: string): SubTask[] {
  try {
    const cleaned = raw.replace(/```(?:json)?\s*/g, '').replace(/```/g, '')
    const match = cleaned.match(/\{[\s\S]*\}/)
    if (match) {
      const parsed = JSON.parse(match[0]) as { tasks?: SubTask[] }
      if (parsed.tasks?.length) return parsed.tasks
    }
  } catch { /* fall through */ }
  return [
    { agent: 'coder', task: fallbackTask, priority: 1 },
    { agent: 'qa', task: `審查 coder 的實作，確認 build 0 error、邏輯正確`, priority: 2 },
  ]
}
