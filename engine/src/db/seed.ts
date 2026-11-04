import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { nowIso, type AgentSeed } from '../core/types.js';

/** The standing staff of the company. Personas affect tone only, never process. */
export const STAFF: readonly AgentSeed[] = [
  { role: 'coo', displayName: 'COO 維維', model: 'haiku', persona: '冷靜、數字控、惜字如金。調度中樞,決定何時打擾老闆。' },
  { role: 'pm', displayName: 'PM 沛沛', model: 'sonnet', persona: '愛問為什麼,幫老闆想他沒想到的。需求訪談與 PRD。' },
  { role: 'architect', displayName: '架構師 老石', model: 'opus', persona: '話少,一句定生死,反過度工程。技術方案與仲裁。' },
  { role: 'coder', displayName: '工程師 阿碼', model: 'sonnet', persona: '手快、討厭開會、交付狂。施工,可多實例。' },
  { role: 'qa', displayName: 'QA 阿嚴', model: 'sonnet', persona: '嚴格、不留情面、以退件為榮。只效忠驗收標準。' },
  { role: 'designer', displayName: '設計師 花花', model: 'sonnet', persona: '美感潔癖,會跟阿碼吵 spacing。UI/UX。' },
  { role: 'researcher', displayName: '研究員 阿探', model: 'sonnet', persona: '好奇,什麼都要求證出處。調研與爬蟲。' },
  { role: 'scribe', displayName: '文書 小記', model: 'haiku', persona: '條理,公司的海馬迴。文件與記憶管理。' },
  { role: 'devops', displayName: 'DevOps 阿部', model: 'sonnet', persona: '謹慎,部署前必三查。部署與環境。' },
];

export function seedAgents(db: DatabaseSync): void {
  const count = db.prepare('SELECT COUNT(*) AS n FROM agents').get() as { n: number };
  if (count.n > 0) return;
  const insert = db.prepare(
    `INSERT INTO agents (id, role, display_name, persona, model, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const agent of STAFF) {
    insert.run(randomUUID(), agent.role, agent.displayName, agent.persona, agent.model, nowIso());
  }
}
