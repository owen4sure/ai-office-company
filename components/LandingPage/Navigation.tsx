'use client'

import { useCallback, useState } from 'react'

export default function Navigation() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const handleScroll = useCallback((id: string) => {
    setMobileMenuOpen(false)
    const element = document.getElementById(id)
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [])

  return (
    <nav className="fixed top-0 w-full z-50 backdrop-blur-md glass-effect border-b border-gray-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
        {/* Logo */}
        <a
          href="#hero"
          onClick={(e) => {
            e.preventDefault()
            handleScroll('hero')
          }}
          className="text-2xl font-bold subtitle-primary cursor-pointer focus-ring rounded px-2 py-1"
        >
          AI Office
        </a>

        {/* 桌面導航 */}
        <div className="hidden sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleScroll('team')}
            className="btn-nav focus-ring"
            aria-label="跳轉到團隊介紹"
          >
            團隊
          </button>
          <button
            type="button"
            onClick={() => handleScroll('how')}
            className="btn-nav focus-ring"
            aria-label="跳轉到工作流程"
          >
            工作流
          </button>
          <button
            type="button"
            onClick={() => handleScroll('highlights')}
            className="btn-nav focus-ring"
            aria-label="跳轉到架構亮點"
          >
            架構亮點
          </button>
          <a
            href="https://github.com/david8015838-create/ai-office"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary focus-ring ml-2"
            style={{ minHeight: '36px', padding: '8px 18px', fontSize: '14px' }}
            aria-label="在 GitHub 上查看 AI Office 原始碼"
          >
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
            </svg>
            GitHub
          </a>
        </div>

        {/* 行動菜單按鈕 */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="sm:hidden text-gray-300 hover:text-white transition focus-ring rounded p-1"
          aria-label="開啟行動菜單"
          aria-expanded={mobileMenuOpen}
        >
          <svg
            className="w-6 h-6"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>
      </div>

      {/* 行動菜單 */}
      {mobileMenuOpen && (
        <div className="sm:hidden border-t border-gray-800 bg-gray-950/95 backdrop-blur-md p-4">
          <div className="flex flex-col gap-3">
            <button
              onClick={() => handleScroll('team')}
              className="text-left text-gray-300 hover:text-white py-2 px-3 rounded transition"
            >
              團隊介紹
            </button>
            <button
              onClick={() => handleScroll('how')}
              className="text-left text-gray-300 hover:text-white py-2 px-3 rounded transition"
            >
              工作流程
            </button>
            <button
              onClick={() => handleScroll('highlights')}
              className="text-left text-gray-300 hover:text-white py-2 px-3 rounded transition"
            >
              架構亮點
            </button>
          </div>
        </div>
      )}
    </nav>
  )
}
