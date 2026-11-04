'use client'

import { useCallback } from 'react'

const NAV_LINKS = [
  { label: '團隊介紹', id: 'team' },
  { label: '工作流程', id: 'how' },
  { label: '架構亮點', id: 'highlights' },
]

export default function Footer() {
  const handleScroll = useCallback((id: string) => {
    const element = document.getElementById(id)
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [])

  return (
    <footer
      className="px-4 sm:px-6 lg:px-8 pb-10 pt-0"
      style={{ background: 'var(--bg-base)' }}
    >
      {/* 漸層分隔線 */}
      <div className="footer-divider" aria-hidden="true" />

      <div className="max-w-7xl mx-auto">
        <div className="grid md:grid-cols-3 gap-10 mb-10">
          {/* 品牌信息 */}
          <div>
            <div
              className="text-2xl font-bold mb-3"
              style={{
                background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}
            >
              AI Office
            </div>
            <p
              className="text-base font-medium mb-1"
              style={{ color: 'var(--text-primary)' }}
            >
              虛擬 AI 辦公室
            </p>
            <p
              className="text-sm mb-4"
              style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}
            >
              讓 AI 團隊為你工作——六位各司其職的 AI 員工，全自動拆解任務、協作交付。
            </p>
            <p
              className="text-xs"
              style={{ color: 'var(--text-muted)', letterSpacing: '0.02em' }}
            >
              Built with Claude · Powered by Anthropic
            </p>
          </div>

          {/* 快速導航 */}
          <div>
            <h4
              className="text-sm font-semibold mb-4 uppercase tracking-widest"
              style={{ color: 'var(--text-muted)' }}
            >
              導航
            </h4>
            <nav className="flex flex-col gap-2" aria-label="頁面導航">
              {NAV_LINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleScroll(link.id)}
                  className="text-left text-sm transition-colors duration-150 focus-ring rounded"
                  style={{ color: 'var(--text-secondary)' }}
                  onMouseEnter={(e) => {
                    ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--text-primary)'
                  }}
                  onMouseLeave={(e) => {
                    ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--text-secondary)'
                  }}
                  aria-label={`跳轉到${link.label}`}
                >
                  {link.label}
                </button>
              ))}
            </nav>
          </div>

          {/* 開源 / GitHub */}
          <div>
            <h4
              className="text-sm font-semibold mb-4 uppercase tracking-widest"
              style={{ color: 'var(--text-muted)' }}
            >
              開源
            </h4>
            <p
              className="text-sm mb-4"
              style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}
            >
              AI Office 是開源專案，歡迎貢獻和 Fork。
            </p>
            <a
              href="https://github.com/david8015838-create/ai-office"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-github focus-ring"
              style={{ minHeight: '40px', padding: '8px 18px', fontSize: '13px' }}
              aria-label="在 GitHub 上查看 AI Office 原始碼"
            >
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
              </svg>
              Fork on GitHub
            </a>
          </div>
        </div>

        {/* 底部版權 */}
        <div
          className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-6"
          style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}
        >
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            MIT License · Open Source · © 2026 AI Office
          </span>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Made with Claude · AI Office Framework
          </span>
        </div>
      </div>
    </footer>
  )
}
