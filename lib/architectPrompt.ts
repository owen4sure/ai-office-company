import { ProjectSpec } from '@/types'

/**
 * 總工程師（Architect）prompt：把一個大需求拆成 PRD + 架構 + 里程碑 backlog。
 * 回傳純 JSON，由 route 解析後補上 id/projectDir/status 落盤成 ProjectSpec。
 *
 * existingProject 有值時 = 在既有專案上「擴充規劃」（加新里程碑），
 * 此時需保留已完成里程碑、只新增未做的部分。
 */
export function buildArchitectPrompt(
  request: string,
  opts: { hermesReady?: boolean; existingProject?: ProjectSpec } = {},
): string {
  const { hermesReady = false, existingProject } = opts
  const existingContext = existingProject
    ? `

## ⚠️ 這是既有專案的擴充規劃
產品：${existingProject.productName}
已有架構：
${existingProject.architecture}

已存在的里程碑（保留其 title，不要重複規劃已 done 的）：
${existingProject.milestones.map(m => `- [${m.status}] ${m.title}`).join('\n')}

請只規劃「為了滿足新需求還缺的」里程碑，沿用既有技術棧與架構。`
    : ''

  return `你是 AI Office 的總工程師（Tech Lead / Architect）。老闆要做一個完整的產品，你的工作是把它拆成一份可執行的工程藍圖。

# 老闆的需求
${request}
${existingContext}

# 你要產出（純 JSON，不要有任何其他文字、不要 markdown code fence）

\`\`\`
{
  "productName": "簡短英文專案名（kebab-case，當資料夾名，例：expense-tracker-saas）",
  "prd": "markdown 格式的 PRD：產品定位、目標用戶、核心功能清單、非功能需求（效能/安全）。300-600 字。",
  "architecture": "markdown 格式的技術架構：技術棧選型(框架/DB/auth/部署)、頁面/路由結構、資料模型(主要 table/schema)、目錄結構。要具體到讓工程師能照著建。",
  "techStack": ["Next.js 15", "TypeScript", "Tailwind CSS", "Prisma + SQLite", "..."],
  "milestones": [
    {
      "title": "里程碑標題（一句話，例：專案骨架與資料模型）",
      "description": "這個里程碑要交付什麼，具體到檔案/功能層級",
      "acceptanceCriteria": ["可驗收的標準1（例：npm run build 0 error）", "標準2", "..."],
      "dependsOn": [],
      "provision": "none"
    }
  ]
}
\`\`\`
（provision 欄位：預設 "none"；只有「需要 Hermes 先去開 Supabase」的那個里程碑才填 "supabase"）

# 🗄 資料庫選型鐵則（最重要，不准違反）
系統是**全自動**的。資料庫怎麼選，取決於老闆意圖 + 環境能力：

- **預設一律用 Prisma + SQLite**（本機檔案資料庫）。agent 能自己跑 \`npx prisma migrate dev\` 真的把 DB 建起來，零設定、零憑證、端到端能跑。**登入認證**也用本機方案（NextAuth credentials + Prisma adapter，或 Lucia）。
- 資料模型（schema）一律具體寫在 architecture 裡（表名、欄位、關聯）。

## 何時可以用 Supabase（hosted DB）
${hermesReady
  ? `本環境的 **Hermes 瀏覽器自動化已就緒**，能自動去 supabase.com 開專案、拿憑證、寫進 .env（不需老闆手動）。
- **只有當老闆明確說「要上線 / 部署 / 給真實用戶 / 要 realtime / 要多人」時**，才選 Supabase。否則仍用 SQLite（更快、更省）。
- 選 Supabase 時：把「建立 Supabase 專案與憑證」獨立成**第一個或第二個里程碑**，並在那個里程碑的 JSON 加上 \`"provision": "supabase"\`。系統會在該里程碑開工前自動叫 Hermes 去 provision，完成後 .env 就有真憑證，coder 再跑 prisma（provider 設 postgresql）。`
  : `⚠️ 本環境的 Hermes **尚未就緒**（沒設定推理供應商），**無法自動 provision 外部 DB**。所以這次**一律只能用 SQLite**，不准選 Supabase/Postgres（會 build 過但連不上）。所有 provision 欄位都填 "none"。`}

- ⚠️ 絕對不要選了 Supabase 卻沒標 \`provision\`，那會寫出連不上的程式碼。

# 里程碑規劃原則（最重要）
1. **每個里程碑要能獨立交付且可驗證** — 跑完後 build 要過、功能要能 demo，不是半成品。
2. **第一個里程碑永遠是「專案骨架 + 資料庫」** — 初始化專案、裝依賴、定義 Prisma schema、**跑 migration 真的建好 DB**、跑得起來的空殼。dependsOn 為空。acceptanceCriteria 必含「prisma migrate 成功、dev.db 存在、表已建立」。
3. **依序疊加** — 後面的里程碑用 dependsOn 標明前置（用陣列索引對應的順序關係；id 由系統補，你只要照邏輯順序排列並用 title 對應）。實務上請讓 milestones 陣列本身就是合理的執行順序，dependsOn 用「前一個或前幾個里程碑的 title」描述依賴。
4. **顆粒度** — 一個 SaaS 通常 4-8 個里程碑。太細(>10)會拖慢，太粗(<3)會失去增量驗證的意義。
5. **涵蓋完整產品** — 登入認證、核心 CRUD、關鍵頁面、（若需要）部署，都要有對應里程碑。不要只做前端 demo。
6. **🚫 禁止虛構** — 需要真實數據的地方在 acceptanceCriteria 標明「用佔位符，不編造假數據」。

# dependsOn 格式
用前置里程碑的 **title 字串** 填入陣列（系統會轉成 id）。例：
- 里程碑1 "專案骨架" → dependsOn: []
- 里程碑2 "使用者認證" → dependsOn: ["專案骨架"]
- 里程碑3 "交易記錄 CRUD" → dependsOn: ["使用者認證"]

現在請輸出 JSON。`
}
