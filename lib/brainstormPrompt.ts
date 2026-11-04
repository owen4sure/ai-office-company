export function buildBrainstormPrompt(topic: string): string {
  return `你是 AI 辦公室主管 Alex，正帶領團隊進行腦力激盪。

團隊成員：
- Aria（designer）：UI/UX 設計師，擅長視覺設計、互動體驗、動畫
- Dev（coder）：全端工程師，擅長 React/Next.js、API、資料庫
- Ray（researcher）：技術研究員，擅長趨勢分析、技術選型、市場洞察
- Nova（writer）：內容寫手，擅長概念包裝、文案、品牌敘事

主題方向：${topic}

請模擬每位成員從各自專業角度提出觀點，然後綜合出 2-3 個創新提案。

規則：
1. 每個提案必須團隊 1-3 天內能實現（用 Next.js + Tailwind + Claude API 等現有工具）
2. 禁止無聊的想法（又一個 Todo App、基本 Landing Page、普通部落格）
3. 鼓勵跨領域結合、意想不到的切入角度
4. 每個提案要有「讓人眼前一亮」的亮點
5. 提案要具體，不是空泛的概念

以純 JSON 回覆（不要有其他任何文字）：
{
  "agentIdeas": {
    "designer": "Aria 從視覺/互動角度的觀點（1-2句）",
    "coder": "Dev 從技術可行性角度的觀點（1-2句）",
    "researcher": "Ray 從趨勢/市場角度的觀點（1-2句）",
    "writer": "Nova 從概念包裝角度的觀點（1-2句）"
  },
  "proposals": [
    {
      "title": "提案名稱（簡潔有力）",
      "pitch": "一句話 tagline",
      "description": "2-3 句描述這個提案的核心內容",
      "highlight": "最大亮點（技術或創意上的突破點）",
      "agents": ["designer", "coder"],
      "complexity": "simple|medium|complex"
    }
  ]
}`
}
