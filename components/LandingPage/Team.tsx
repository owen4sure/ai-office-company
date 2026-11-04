'use client'

interface TeamMember {
  id: string
  name: string
  title: string
  letter: string
  accentColor: string
  accentRgb: string
  points: string[]
}

const TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'alex',
    name: 'Alex',
    title: '專案經理 · Project Manager',
    letter: 'A',
    accentColor: '#60a5fa',
    accentRgb: '96,165,250',
    points: [
      '理解用戶意圖，識別任務類型',
      '規劃執行步驟，協調各部門',
      '確認需求後啟動協作流程',
    ],
  },
  {
    id: 'dev',
    name: 'Dev',
    title: '工程師 · Engineer',
    letter: 'D',
    accentColor: '#34d399',
    accentRgb: '52,211,153',
    points: [
      '執行具體開發與技術實作',
      '根據規格完成功能交付',
      '接收 QA 反饋進行修正',
    ],
  },
  {
    id: 'aria',
    name: 'Aria',
    title: 'UI/UX 設計師 · Designer',
    letter: 'Ar',
    accentColor: '#c084fc',
    accentRgb: '192,132,252',
    points: [
      '設計介面視覺與互動邏輯',
      '確保設計系統一致性',
      '提供設計規格給 Dev 實作',
    ],
  },
  {
    id: 'tester',
    name: 'Tester',
    title: 'QA 測試員 · Quality Assurance',
    letter: 'T',
    accentColor: '#f87171',
    accentRgb: '248,113,113',
    points: [
      '技術面功能測試與 Bug 驗證',
      '最多 3 輪自動修正迴圈',
      '通過後移交 UX 測試',
    ],
  },
  {
    id: 'uma',
    name: 'Uma',
    title: 'UX 體驗測試 · UX Tester',
    letter: 'U',
    accentColor: '#22d3ee',
    accentRgb: '34,211,238',
    points: [
      '以用戶視角審視最終成果',
      '評估易用性與體驗流暢度',
      '最多 2 輪使用者體驗優化',
    ],
  },
  {
    id: 'memo',
    name: 'Memo',
    title: '文件管理員 · Documentation',
    letter: 'M',
    accentColor: '#fbbf24',
    accentRgb: '251,191,36',
    points: [
      '整理任務結果與執行摘要',
      '更新各 Agent 的知識記憶',
      '確保知識在團隊中持久傳承',
    ],
  },
]

interface AgentCardProps {
  member: TeamMember
  delay: number
}

function AgentCard({ member, delay }: AgentCardProps) {
  const cardStyle: React.CSSProperties = {
    '--accent-rgb': member.accentRgb,
    animationDelay: `${delay}s`,
  } as React.CSSProperties

  return (
    <article
      className="team-card fade-in"
      style={cardStyle}
      aria-label={`${member.name} — ${member.title}`}
      tabIndex={0}
    >
      {/* 卡片頭部 120px */}
      <div className="agent-card-header">
        <div className="agent-card-header-bg" aria-hidden="true" />
        <div className="agent-card-header-glow" aria-hidden="true" />

        {/* 頭像圓形 + 脈動環 */}
        <div className="agent-avatar" role="img" aria-label={`${member.name} avatar`}>
          <span className="agent-avatar-letter">{member.letter}</span>
          <div className="agent-avatar-ring agent-ring-1" aria-hidden="true" />
          <div className="agent-avatar-ring agent-ring-2" aria-hidden="true" />
        </div>

        {/* 在線徽章 */}
        <div className="agent-online-badge" aria-label="Agent 在線中">
          <span className="agent-online-badge-dot" aria-hidden="true" />
          <span className="agent-online-badge-text">ONLINE</span>
        </div>
      </div>

      {/* 卡片內容 */}
      <div className="agent-card-body">
        <h3 className="agent-name">{member.name}</h3>
        <p className="agent-role-title">{member.title}</p>
        <ul className="agent-skills" aria-label={`${member.name} 的職責`}>
          {member.points.map((point, idx) => (
            <li key={idx} className="agent-skill-item">
              {point}
            </li>
          ))}
        </ul>
      </div>
    </article>
  )
}

export default function Team() {
  return (
    <section
      id="team"
      className="py-28 px-4 sm:px-6 lg:px-8"
      style={{ background: 'linear-gradient(180deg, var(--bg-base) 0%, var(--bg-surface) 50%, var(--bg-base) 100%)' }}
    >
      <div className="max-w-7xl mx-auto">
        {/* Section Header */}
        <header className="section-header">
          <span className="eyebrow-label">THE TEAM</span>
          <h2 className="section-title">認識團隊</h2>
          <p className="section-subtitle">
            六位各司其職的 AI 員工，組成高效協作的虛擬辦公室
          </p>
        </header>

        {/* 團隊卡片網格 */}
        <div className="team-grid" role="list" aria-label="AI Office 團隊成員列表">
          {TEAM_MEMBERS.map((member, idx) => (
            <div key={member.id} role="listitem">
              <AgentCard member={member} delay={idx * 0.08} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
