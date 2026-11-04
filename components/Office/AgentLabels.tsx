'use client'
import { AgentId, AgentState } from '@/types'

// Mirrors LAYOUT in OfficeCanvas.tsx (position data only)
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
  manager:    '#FFD700',
  coder:      '#00FF41',
  qa:         '#F1C40F',
  designer:   '#FF69B4',
  scribe:     '#D7BDE2',
  uxTester:   '#1ABC9C',
  researcher: '#26A69A',
  devops:     '#7E57C2',
  writer:     '#FF8F00',
}

const DOT_COLOR: Record<AgentState, string> = {
  idle:     '#555',
  thinking: '#FFA726',
  typing:   '#42A5F5',
  talking:  '#66BB6A',
  resting:  '#78909C',
  done:     '#26C6DA',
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
          0%, 100% { opacity: 1;   transform: scale(1);   }
          50%       { opacity: 0.4; transform: scale(1.5); }
        }
      `}</style>

      {AGENT_IDS.map(agentId => {
        const { cx, dy, s } = LAYOUT[agentId]
        // Position label just below chin: headBottom ≈ dy - lean + 6 - 8*s = dy - 20*s + 6
        // Adding 2px padding → dy - 20*s + 8. This keeps row-2 labels (y≈292) clear of row-3 faces (y≈364).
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
            transform: 'translateX(-50%)',
            background: isManager ? 'rgba(28,18,0,0.92)' : 'rgba(0,0,0,0.82)',
            border:     isManager ? '1px solid #C8A800' : '1px solid rgba(255,255,255,0.07)',
            borderRadius: 4,
            padding:   '2px 10px 3px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
          }}>
            {/* Name */}
            <div style={{
              fontSize: 10, fontWeight: 700, color: '#F2F2F2',
              fontFamily: 'system-ui, sans-serif', lineHeight: 1.4,
              letterSpacing: 0.3,
            }}>{name}{state === 'resting' ? ' 💤' : ''}</div>

            {/* Role */}
            <div style={{
              fontSize: 8.5, color: accent,
              fontFamily: 'system-ui, sans-serif', lineHeight: 1.2,
            }}>{role}</div>

            {/* State dot (right side) */}
            <div style={{
              position: 'absolute', right: -10, top: '50%',
              marginTop: -4,
              width: 8, height: 8, borderRadius: '50%',
              background: dotColor,
              boxShadow: isActive ? `0 0 6px 1px ${dotColor}` : 'none',
              animation: isActive ? 'agentDotPulse 1.4s ease-in-out infinite' : 'none',
            }} />
          </div>
        )
      })}
    </div>
  )
}
