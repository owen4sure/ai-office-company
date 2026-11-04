'use client'

interface HighlightCard {
  icon: string
  title: string
  description: string
  fromColor: string
  toColor: string
  fromRgb: string
}

const HIGHLIGHTS: HighlightCard[] = [
  {
    icon: '🔄',
    title: '雙重品質把關',
    description:
      'Tester 負責技術層面的功能驗證，Uma 負責使用者體驗審查，兩道關卡確保交付品質。',
    fromColor: '#6366f1',
    toColor: '#8b5cf6',
    fromRgb: '99,102,241',
  },
  {
    icon: '🧠',
    title: '持久記憶系統',
    description:
      '每次任務完成後，Memo 更新各 Agent 的知識檔案，讓團隊在跨對話中持續學習成長。',
    fromColor: '#06b6d4',
    toColor: '#6366f1',
    fromRgb: '6,182,212',
  },
  {
    icon: '🔁',
    title: '自動修正迴圈',
    description:
      '測試失敗自動觸發重試機制，QA 最多 3 輪、UX 最多 2 輪，避免無限迴圈的同時保障品質。',
    fromColor: '#8b5cf6',
    toColor: '#c084fc',
    fromRgb: '139,92,246',
  },
]

export default function Highlights() {
  return (
    <section
      id="highlights"
      className="py-28 px-4 sm:px-6 lg:px-8"
      style={{ background: 'linear-gradient(180deg, var(--bg-surface) 0%, var(--bg-base) 100%)' }}
    >
      <div className="max-w-5xl mx-auto">
        {/* Section Header */}
        <header className="section-header">
          <span className="eyebrow-label">ARCHITECTURE</span>
          <h2 className="section-title">架構亮點</h2>
          <p className="section-subtitle">讓 AI 協作真正可靠的三大設計</p>
        </header>

        <div className="grid md:grid-cols-3 gap-8 stagger-in">
          {HIGHLIGHTS.map((highlight, idx) => (
            <article
              key={idx}
              className="highlight-card"
              style={{
                '--hl-from': highlight.fromColor,
                '--hl-to': highlight.toColor,
                '--hl-rgb': highlight.fromRgb,
              } as React.CSSProperties}
              aria-label={highlight.title}
            >
              {/* Icon 圓角方塊 */}
              <div className="highlight-icon" aria-hidden="true">
                {highlight.icon}
              </div>

              <h3
                style={{
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  letterSpacing: '-0.015em',
                  color: 'var(--text-primary)',
                  marginBottom: '0.75rem',
                }}
              >
                {highlight.title}
              </h3>
              <p
                style={{
                  fontSize: '14px',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.65,
                }}
              >
                {highlight.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
