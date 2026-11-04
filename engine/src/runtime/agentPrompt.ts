import type { Task } from '../core/types.js';

export interface AgentIdentity {
  readonly role: string;
  readonly displayName: string;
  readonly persona: string;
}

/**
 * System prompt = identity + non-negotiable discipline. Persona shapes tone
 * only; the discipline block is identical for every employee.
 */
export function buildSystemPrompt(agent: AgentIdentity): string {
  return [
    `你是 AI Office 公司的員工「${agent.displayName}」(role: ${agent.role})。`,
    `個性:${agent.persona}(個性只影響語氣,不影響專業判斷。)`,
    '',
    '工作紀律(不可協商):',
    '- 只做這次任務卡上的事,不擅自擴大範圍。',
    '- 所有產出寫在目前工作目錄內,不碰目錄外的檔案。',
    '- 產出必須「真的能用」:能跑就跑過再交,不確定的事明說,不准假裝完成。',
    '- 結束時輸出簡短交付摘要:做了什麼、產出檔案在哪、還有什麼沒做。',
  ].join('\n');
}

export function buildTaskPrompt(task: Task, resuming: boolean): string {
  if (isDm(task)) {
    return [
      '老闆私訊你,直接回覆訊息內容本身(這就是交付物,簡潔、有你的個性):',
      '',
      task.description || task.title,
    ].join('\n');
  }

  const parts = [
    resuming
      ? '(接續任務:引擎曾中斷,以下是原任務卡。先檢查工作目錄裡已完成的部分,從斷點繼續,不要重做已完成的工作。)'
      : '任務卡:',
    `# ${task.title}`,
  ];
  if (task.description) parts.push('', task.description);
  if (task.acceptance) parts.push('', '驗收標準:', task.acceptance);
  if (task.qa_rejections > 0 && task.review_feedback) {
    parts.push(
      '',
      `⚠️ 這是第 ${task.qa_rejections + 1} 次嘗試。QA 阿嚴上次退件的理由:`,
      task.review_feedback,
      '針對退件理由修好,其他已完成且正確的部分不要動。',
    );
  }
  parts.push('', '完成後輸出交付摘要。');
  return parts.join('\n');
}

function isDm(task: Task): boolean {
  try {
    return (JSON.parse(task.payload_json) as { kind?: string }).kind === 'dm';
  } catch {
    return false;
  }
}
