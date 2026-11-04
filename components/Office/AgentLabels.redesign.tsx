'use client'
import { AgentId, AgentState } from '@/types'

const LAYOUT: Record<AgentId, { cx: number; dy: number; s: number }> = {
  manager:    { cx: 600,  dy: 260, s: 3.2 },
  coder:      { cx: 200,  dy: 340, s: 2.8 },
  researcher: { cx: 440,  dy: 340, s: 2.8 },
  designer:   { cx: 760,  dy: 340, s: 2.8 },
  writer:     { cx: 1000, dy: 340, s: 2.8 },
  devops:     { cx: 200,  dy: 420, s: 2.8 },
  uxTester:   { cx: 430,  dy: 420, s: 2.8 },
  qa:         { cx: 710,  dy: 420, s: 2.8 },
  scribe:     { cx: 940,  dy: 420, s: 2.8 },
}

const ROLE_LABELS: Record<AgentId, string> = {
  manager:    '專案主管',
  coder:      '工程師',
  qa:         'QA 測試',
  designer:   'UI/UX 設計',
  scribe:     '文件管理',
  uxTester:   'UX 測試員',
  researcher: '技術研究員',
  devops:     'DevOps 工程師',
  writer:     '內容寫手',
}

const ACCENT: Record<AgentId, string> = {
  manager:    '#8b5cf6',  // violet (authority)
  coder:      '#10b981',  // emerald (code)
  qa:         '#f59e0b',  // amber (testing)
  designer:   '#ec4899',  // pink (design)
  scribe:     '#d1d5db',  // gray (documents)
  uxTester:   '#06b6d4',  // cyan (user experience)
  researcher: '#14b8a6',  // teal (research)
  devops:     '#a855f7',  // purple (ops)
  writer:     '#f97316',  // orange (content)
}

const DOT_COLOR: Record<AgentState, string> = {
  idle:     '#6b7280',  // gray-500
  thinking: '#f59e0b',  // amber-500
  typing:   '#06b6d4',  // cyan-500
  talking:  '#10b981',  // emerald-500
  resting:  '#78909c',  // blue-gray-500
  done:     '#8b5cf6',  // violet-500
}

const AGENT_IDS: AgentId[] = ['researcher', 'writer', 'devops', 'coder', 'manager', 'qa', 'uxTester', 'scribe', 'designer']
const CANVAS_W = 1200, CANVAS_H = 500

interface Props {
  agentStates: Record<AgentId, AgentState>
  agentNames:  Record<AgentId, string>
}

export default function AgentLabels({ agentStates, agentNames }: Props) {
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <style>{`
        @keyframes agentDotPulse {
          0%, 100% {
            opacity: 1;
            transform: scale(1);
            filter: drop-shadow(0 0 0px currentColor);
          }
          50% {
            opacity: 0.5;
            transform: scale(1.8);
            filter: drop-shadow(0 0 8px currentColor);
          }
        }

        @keyframes labelFloat {
          0%, 100% { transform: translateX(-50%) translateY(0); }
          50% { transform: translateX(-50%) translateY(-3px); }
        }
      `}</style>

      {AGENT_IDS.map(agentId => {
        const { cx, dy, s } = LAYOUT[agentId]
        const tagY   = dy - Math.round(s * 20) + 8
        const left   = `${(cx / CANVAS_W) * 100}%`
        const top    = `${(tagY / CANVAS_H) * 100}%`
        const name   = agentNames[agentId] ?? agentId
        const role   = ROLE_LABELS[agentId]
        const state  = agentStates[agentId] ?? 'idle'
        const accent = ACCENT[agentId]
        const dotColor   = DOT_COLOR[state]
        const isActive   = state !== 'idle' && state !== 'resting'
        const isManager  = agentId === 'manager'

        return (
          <div key={agentId} style={{
            position:  'absolute',
            left, top,
            animation: isActive ? 'labelFloat 2s ease-in-out infinite' : 'none',
            // Glass-effect + gradient-glow
            background: isManager
              ? 'linear-gradient(135deg, rgba(139, 92, 246, 0.15) 0%, rgba(88, 28, 135, 0.1) 100%)'
              : 'rgba(17, 24, 39, 0.85)',
            backdropFilter: 'blur(12px)',
            border: isManager
              ? '1.5px solid rgba(139, 92, 246, 0.4)'
              : '1px solid rgba(139, 92, 246, 0.2)',
            borderRadius: 6,
            padding: '4px 12px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            boxShadow: isManager
              ? '0 4px 16px rgba(139, 92, 246, 0.12), 0 0 1px rgba(255,255,255,0.1)'
              : '0 2px 8px rgba(0,0,0,0.2)',
          }}>
            {/* Name — bold, white */}
            <div style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#ffffff',
              fontFamily: 'system-ui, sans-serif',
              lineHeight: 1.3,
              letterSpacing: 0.2,
            }}>{name}</div>

            {/* Role — accent color */}
            <div style={{
              fontSize: 9,
              color: accent,
              fontFamily: 'system-ui, sans-serif',
              lineHeight: 1.1,
              fontWeight: 500,
              marginTop: 2,
            }}>{role}</div>

            {/* State dot (floating right) */}
            <div style={{
              position: 'absolute',
              right: -11,
              top: '50%',
              marginTop: -5,
              width: 10,
              height: 10,
              borderRadius: '50%',
              background: dotColor,
              color: dotColor,
              boxShadow: isActive
                ? `0 0 12px 2px ${dotColor}99, inset 0 0 4px rgba(255,255,255,0.4)`
                : `0 2px 4px rgba(0,0,0,0.3)`,
              animation: isActive ? 'agentDotPulse 1.2s ease-in-out infinite' : 'none',
              border: '1px solid rgba(255,255,255,0.2)',
            }} />
          </div>
        )
      })}
    </div>
  )
}
