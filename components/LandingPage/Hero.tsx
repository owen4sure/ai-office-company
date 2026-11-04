'use client'

import { useCallback } from 'react'

interface HeroProps {
  onCta?: () => void
}

const AGENT_PILLS = [
  { id: 'alex',   label: 'Alex · PM',       cls: 'pill-alex'   },
  { id: 'dev',    label: 'Dev · Engineer',   cls: 'pill-dev'    },
  { id: 'aria',   label: 'Aria · Designer',  cls: 'pill-aria'   },
  { id: 'tester', label: 'Tester · QA',      cls: 'pill-tester' },
  { id: 'uma',    label: 'Uma · UX',         cls: 'pill-uma'    },
  { id: 'memo',   label: 'Memo · Docs',      cls: 'pill-memo'   },
]

export default function Hero({ onCta }: HeroProps) {
  const handleScroll = useCallback((id: string) => {
    const element = document.getElementById(id)
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [])

  return (
    <section
      id="hero"
      className="min-h-screen flex items-center justify-center relative pt-20 overflow-hidden"
      style={{ background: 'var(--bg-base)' }}
    >
      {/* 多層背景光暈 */}
      <div className="absolute inset-0 -z-10" aria-hidden="true">
        {/* 主光暈（品牌藍紫） */}
        <div
          className="absolute rounded-full blur-3xl"
          style={{
            top: '15%',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '60vw',
            height: '40vh',
            background: 'radial-gradient(ellipse, rgba(99,102,241,0.18) 0%, rgba(139,92,246,0.12) 40%, transparent 70%)',
          }}
        />
        {/* 次光暈左下 */}
        <div
          className="absolute rounded-full blur-3xl"
          style={{
            bottom: '20%',
            left: '10%',
            width: '400px',
            height: '300px',
            background: 'radial-gradient(ellipse, rgba(6,182,212,0.08) 0%, transparent 70%)',
            animation: 'float 8s ease-in-out infinite',
          }}
        />
        {/* 次光暈右上 */}
        <div
          className="absolute rounded-full blur-3xl"
          style={{
            top: '10%',
            right: '10%',
            width: '300px',
            height: '250px',
            background: 'radial-gradient(ellipse, rgba(139,92,246,0.1) 0%, transparent 70%)',
            animation: 'float 10s ease-in-out infinite 2s',
          }}
        />
        {/* 細格線背景 */}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `
              linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
              linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)
            `,
            backgroundSize: '48px 48px',
          }}
        />
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center fade-in">
        {/* 狀態徽章 */}
        <div className="flex justify-center mb-6">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass-effect">
            <span className="status-online" aria-hidden="true" />
            <span className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
              All 6 agents online · 全員就緒
            </span>
          </div>
        </div>

        {/* Eyebrow label */}
        <div className="flex justify-center mb-4">
          <span className="eyebrow-label">Virtual AI Office</span>
        </div>

        {/* 主標題 */}
        <h1
          className="mb-4"
          style={{
            fontSize: 'clamp(3rem, 9vw, 6rem)',
            fontWeight: 900,
            letterSpacing: '-0.04em',
            lineHeight: 1.0,
            background: 'linear-gradient(135deg, #f0f4ff 0%, #c7d2fe 50%, #a5b4fc 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
          }}
        >
          AI Office
        </h1>

        {/* 副標題 */}
        <p className="subtitle-primary text-2xl mb-6" aria-label="虛擬 AI 辦公室">
          虛擬 AI 辦公室
        </p>

        {/* 描述文字 */}
        <p
          className="text-lg leading-relaxed mb-10 max-w-2xl mx-auto"
          style={{ color: 'var(--text-secondary)' }}
        >
          用自然語言描述你的需求，AI 團隊自動拆解任務、分工協作、品質把關，完整交付成果。
        </p>

        {/* CTA 組合 */}
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => {
              onCta?.()
              handleScroll('team')
            }}
            className="btn-primary focus-ring"
            aria-label="認識團隊，開始體驗 AI Office"
          >
            認識團隊
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => handleScroll('how')}
            className="btn-secondary focus-ring"
            aria-label="了解工作流程"
          >
            了解工作流程
          </button>
        </div>

        {/* Agent Pills 排 */}
        <div className="hero-agent-row" role="list" aria-label="AI Office 團隊成員">
          {AGENT_PILLS.map((pill) => (
            <span key={pill.id} className={`agent-pill ${pill.cls}`} role="listitem">
              <span className="agent-pill-dot" aria-hidden="true" />
              {pill.label}
            </span>
          ))}
        </div>
      </div>

      {/* 下滑提示 */}
      <div
        className="absolute bottom-8 left-1/2"
        style={{ transform: 'translateX(-50%)', animation: 'float 2.5s ease-in-out infinite' }}
        aria-hidden="true"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="rgba(255,255,255,0.3)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </div>
    </section>
  )
}
