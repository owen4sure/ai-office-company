'use client'

interface FlowStep {
  icon: string
  title: string
  description: string
  highlight?: boolean
  rows?: Array<{ label: string; arrow: string; value: string; highlight?: boolean }>
}

interface WorkflowPhase {
  phase: string
  title: string
  steps: FlowStep[]
}

const WORKFLOW_PHASES: WorkflowPhase[] = [
  {
    phase: 'Phase A',
    title: '意圖理解',
    steps: [
      {
        icon: '💬',
        title: '用戶輸入',
        description: '用戶以自然語言描述需求，無需填寫表單',
      },
      {
        icon: '🧠',
        title: 'Alex 分析',
        description: 'Alex 分析語意，判斷任務類型與複雜度',
      },
      {
        icon: '🎯',
        title: '決策邏輯',
        description: '',
        highlight: true,
        rows: [
          { label: '閒聊', arrow: '→', value: '直接回應' },
          { label: '不明確', arrow: '→', value: '追問釐清' },
          { label: '明確任務', arrow: '→', value: '規劃 + 確認 → Phase B', highlight: true },
        ],
      },
    ],
  },
  {
    phase: 'Phase B',
    title: '協作執行',
    steps: [
      {
        icon: '📋',
        title: 'Alex 分派',
        description: '根據任務拆解工作，指派給對應 Agent',
      },
      {
        icon: '⚙️',
        title: 'Dev 開發',
        description: '執行開發實作，完成後提交審查',
      },
      {
        icon: '🔍',
        title: 'Tester QA',
        description: '執行技術測試，失敗最多重試 3 輪',
      },
      {
        icon: '✨',
        title: 'Uma UX',
        description: '從用戶視角審查，失敗最多重試 2 輪',
      },
      {
        icon: '📝',
        title: 'Memo 整理',
        description: '整理執行摘要並更新團隊記憶，完成交付',
      },
      {
        icon: '✅',
        title: '完成',
        description: '',
      },
    ],
  },
]

function FlowStepComponent({ step }: { step: FlowStep }) {
  if (step.highlight && step.rows) {
    return (
      <div
        className="flow-step"
        style={{
          background: 'linear-gradient(135deg, rgba(99,102,241,0.08) 0%, rgba(139,92,246,0.06) 100%)',
          borderColor: 'rgba(99,102,241,0.2)',
        }}
      >
        <div
          style={{
            fontSize: '12px',
            fontWeight: 700,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'var(--brand-primary)',
            marginBottom: '0.75rem',
          }}
        >
          決策邏輯
        </div>
        <div className="space-y-3">
          {step.rows.map((row, idx) => (
            <div key={idx} className="flex items-start gap-3" style={{ fontSize: '14px' }}>
              <span style={{ color: 'var(--agent-aria)', fontWeight: 600, minWidth: '4rem' }}>
                {row.label}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>{row.arrow}</span>
              <span style={{ color: row.highlight ? 'var(--agent-alex)' : 'var(--text-secondary)', fontWeight: row.highlight ? 600 : 400 }}>
                {row.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (step.title === '完成') {
    return (
      <div
        className="flow-step"
        style={{
          background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
          border: 'none',
          boxShadow: '0 0 32px rgba(99,102,241,0.35), 0 8px 24px rgba(0,0,0,0.4)',
        }}
      >
        <div className="flex gap-4 items-center justify-center">
          <div style={{ fontSize: '1.75rem' }}>{step.icon}</div>
          <h4 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#fff' }}>{step.title}</h4>
        </div>
      </div>
    )
  }

  return (
    <div className="flow-step">
      <div className="flex gap-4 items-start">
        <div className="flow-icon" aria-hidden="true">{step.icon}</div>
        <div className="flex-1">
          <h4 style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.375rem', fontSize: '15px' }}>
            {step.title}
          </h4>
          {step.description && (
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              {step.description}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

export default function Workflow() {
  return (
    <section
      id="how"
      className="py-28 px-4 sm:px-6 lg:px-8"
      style={{ background: 'var(--bg-base)' }}
    >
      <div className="max-w-5xl mx-auto">
        {/* Section Header */}
        <header className="section-header">
          <span className="eyebrow-label">HOW IT WORKS</span>
          <h2 className="section-title">工作流程</h2>
          <p className="section-subtitle">從輸入到交付，兩階段全自動協作流程</p>
        </header>

        {WORKFLOW_PHASES.map((phase, phaseIdx) => (
          <div
            key={phase.phase}
            className="mb-16 fade-in"
            style={{ animationDelay: `${phaseIdx * 0.15}s` }}
          >
            {/* Phase 標籤 */}
            <div className="inline-flex items-center gap-3 mb-8">
              <div
                style={{
                  padding: '6px 16px',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '13px',
                  letterSpacing: '0.02em',
                  boxShadow: '0 0 16px rgba(99,102,241,0.35)',
                }}
              >
                {phase.phase}
              </div>
              <h3
                style={{
                  fontSize: '1.5rem',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  letterSpacing: '-0.015em',
                }}
              >
                {phase.title}
              </h3>
            </div>

            {/* 流程步驟 */}
            <div className="space-y-3">
              {phase.steps.map((step, stepIdx) => (
                <div key={stepIdx}>
                  <FlowStepComponent step={step} />
                  {stepIdx < phase.steps.length - 1 && (
                    <div className="flow-connector" aria-hidden="true">↓</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
