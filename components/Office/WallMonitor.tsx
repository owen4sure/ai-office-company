'use client'
import { useState, useEffect, useCallback } from 'react'

// ── Canvas coordinate reference (1200 × 500) ──
// Window right edge: ~x 136.  Monitor occupies x 148–266, y 44–128
// As CSS % of the aspect-ratio wrapper (same as canvas):
//   left  = 148/1200 = 12.33%   width  = 118/1200 = 9.83%
//   top   =  44/500  =  8.8%    height =  84/500  = 16.8%

interface Usage { pct: number; resetsAt: string | null }

function useCountdown(resetsAt: string | null): string {
  const [label, setLabel] = useState('')
  useEffect(() => {
    if (!resetsAt) { setLabel(''); return }
    const ms = new Date(resetsAt).getTime()
    const tick = () => {
      const diff = ms - Date.now()
      if (diff <= 0) { setLabel('↺'); return }
      const h = Math.floor(diff / 3_600_000)
      const m = Math.floor((diff % 3_600_000) / 60_000)
      setLabel(h > 0 ? `↺${h}h${m}m` : `↺${m}m`)
    }
    tick()
    const id = setInterval(tick, 30_000)
    return () => clearInterval(id)
  }, [resetsAt])
  return label
}

function Bar({ pct }: { pct: number }) {
  const color = pct >= 80 ? '#ff4444' : pct >= 50 ? '#ffaa00' : '#00ee55'
  const glow  = pct >= 80 ? 'rgba(255,60,60,0.5)' : pct >= 50 ? 'rgba(255,160,0,0.4)' : 'rgba(0,200,70,0.4)'
  return (
    <div style={{ position: 'relative', height: 5, background: '#0a1a0c', borderRadius: 2, overflow: 'hidden' }}>
      <div style={{
        position: 'absolute', inset: 0, width: `${Math.min(pct, 100)}%`,
        background: color,
        boxShadow: `0 0 4px ${glow}`,
        borderRadius: 2,
        transition: 'width 0.8s ease',
      }} />
    </div>
  )
}

export default function WallMonitor() {
  const [five, setFive] = useState<Usage>({ pct: 0, resetsAt: null })
  const [seven, setSeven] = useState<Usage>({ pct: 0, resetsAt: null })
  const [blink, setBlink] = useState(true)

  const fetch5hCountdown = useCountdown(five.resetsAt)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/cc-usage')
      if (res.ok) {
        const d = await res.json()
        setFive(d.fiveHour ?? { pct: 0, resetsAt: null })
        setSeven(d.sevenDay ?? { pct: 0, resetsAt: null })
      }
    } catch { /* non-critical */ }
  }, [])

  useEffect(() => { refresh() }, [refresh])
  useEffect(() => {
    const id = setInterval(refresh, 60_000)
    return () => clearInterval(id)
  }, [refresh])

  // Blinking cursor
  useEffect(() => {
    const id = setInterval(() => setBlink(b => !b), 700)
    return () => clearInterval(id)
  }, [])

  const fivePct  = five.pct
  const sevenPct = seven.pct
  const mainColor = fivePct >= 80 ? '#ff5555' : fivePct >= 50 ? '#ffbb22' : '#00dd55'
  const glow      = fivePct >= 80 ? 'rgba(255,60,60,0.6)' : fivePct >= 50 ? 'rgba(255,160,0,0.5)' : 'rgba(0,200,80,0.5)'

  return (
    <div style={{
      position: 'absolute',
      left: '12.33%', top: '8.8%',
      width: '9.83%', height: '16.8%',
      pointerEvents: 'none',
    }}>
      {/* Mounting brackets */}
      <div style={{ position: 'absolute', top: -4, left: '15%', width: '20%', height: 4, background: '#2a2a2a', borderRadius: '2px 2px 0 0' }} />
      <div style={{ position: 'absolute', top: -4, right: '15%', width: '20%', height: 4, background: '#2a2a2a', borderRadius: '2px 2px 0 0' }} />

      {/* Outer casing */}
      <div style={{
        position: 'absolute', inset: 0,
        background: 'linear-gradient(145deg, #1e1e1e, #111)',
        borderRadius: 4,
        boxShadow: '0 2px 8px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.06)',
        border: '1px solid #2a2a2a',
        padding: '3px',
        display: 'flex', flexDirection: 'column',
      }}>
        {/* Screen bezel inner */}
        <div style={{
          flex: 1,
          background: '#010a03',
          borderRadius: 2,
          border: '1px solid #001a06',
          overflow: 'hidden',
          padding: '3px 4px 2px',
          display: 'flex', flexDirection: 'column', gap: 2,
          boxShadow: `inset 0 0 12px rgba(0,200,60,0.08), 0 0 6px ${glow}`,
          // CRT scanlines via repeating-linear-gradient
          backgroundImage: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0px, rgba(0,0,0,0.18) 1px, transparent 1px, transparent 3px)',
        }}>

          {/* Header */}
          <div style={{
            textAlign: 'center', fontSize: '0.42em', fontFamily: 'monospace',
            color: mainColor, textShadow: `0 0 5px ${glow}`,
            letterSpacing: '0.05em', lineHeight: 1,
            borderBottom: '1px solid #002a10', paddingBottom: 2,
          }}>
            ◈ USAGE ◈
          </div>

          {/* 5h row */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: '0.38em', fontFamily: 'monospace', color: 'rgba(0,180,50,0.8)' }}>5h</span>
              <span style={{ fontSize: '0.44em', fontFamily: 'monospace', fontWeight: 700,
                color: mainColor, textShadow: `0 0 4px ${glow}` }}>
                {fivePct}%
              </span>
            </div>
            <Bar pct={fivePct} />
            {fetch5hCountdown && (
              <div style={{ fontSize: '0.32em', fontFamily: 'monospace', color: 'rgba(0,150,40,0.6)', textAlign: 'right', lineHeight: 1 }}>
                {fetch5hCountdown}
              </div>
            )}
          </div>

          {/* Divider */}
          <div style={{ height: 1, background: '#002010', margin: '0 2px' }} />

          {/* 7d row */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: '0.38em', fontFamily: 'monospace', color: 'rgba(0,180,50,0.8)' }}>7d</span>
              <span style={{ fontSize: '0.44em', fontFamily: 'monospace', fontWeight: 700,
                color: sevenPct >= 80 ? '#ff5555' : sevenPct >= 50 ? '#ffbb22' : '#00dd55',
                textShadow: `0 0 4px ${sevenPct >= 80 ? 'rgba(255,60,60,0.5)' : sevenPct >= 50 ? 'rgba(255,160,0,0.4)' : 'rgba(0,200,70,0.4)'}` }}>
                {sevenPct}%
              </span>
            </div>
            <Bar pct={sevenPct} />
          </div>

          {/* Footer */}
          <div style={{
            borderTop: '1px solid #002010',
            paddingTop: 1,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <span style={{ fontSize: '0.30em', fontFamily: 'monospace', color: 'rgba(0,140,40,0.55)', letterSpacing: '0.03em' }}>
              CLAUDE CODE · LIVE
            </span>
            <span style={{
              width: 4, height: 4, borderRadius: '50%',
              background: mainColor,
              boxShadow: `0 0 4px ${glow}`,
              opacity: blink ? 1 : 0.2,
              transition: 'opacity 0.1s',
              flexShrink: 0,
            }} />
          </div>
        </div>
      </div>

      {/* Corner screws */}
      {[[-3,-3],[],[],[]].map((_, i) => {
        const corners = [
          { top: -1, left: -1 }, { top: -1, right: -1 },
          { bottom: -1, left: -1 }, { bottom: -1, right: -1 }
        ]
        const pos = corners[i]
        return (
          <div key={i} style={{
            position: 'absolute', ...pos,
            width: 5, height: 5, borderRadius: '50%',
            background: '#1e1e1e', border: '1px solid #333',
          }}>
            <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, background: '#444', transform: 'translateY(-50%)' }} />
            <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: '#444', transform: 'translateX(-50%)' }} />
          </div>
        )
      })}
    </div>
  )
}
