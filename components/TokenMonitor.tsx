'use client'
import { useState, useEffect, useCallback } from 'react'

interface UsageInfo { pct: number; resetsAt: string | null }

function useCountdown(resetsAt: string | null): string {
  const [label, setLabel] = useState('')
  useEffect(() => {
    if (!resetsAt) { setLabel(''); return }
    const resetMs = new Date(resetsAt).getTime()
    const update = () => {
      const diff = resetMs - Date.now()
      if (diff <= 0) { setLabel('已重置'); return }
      const h = Math.floor(diff / 3_600_000)
      const m = Math.floor((diff % 3_600_000) / 60_000)
      setLabel(h > 0 ? `${h}h ${m}m` : `${m}m`)
    }
    update()
    const id = setInterval(update, 60_000)
    return () => clearInterval(id)
  }, [resetsAt])
  return label
}

function pctColor(pct: number) {
  if (pct >= 80) return 'text-red-400'
  if (pct >= 50) return 'text-yellow-400'
  return 'text-green-400'
}

function ProgressBar({ pct }: { pct: number }) {
  const color = pct >= 80 ? 'bg-red-500' : pct >= 50 ? 'bg-yellow-500' : 'bg-green-500'
  return (
    <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
      <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(pct, 100)}%` }} />
    </div>
  )
}

interface Props { refreshTick: number }

export default function TokenMonitor({ refreshTick }: Props) {
  const [open, setOpen] = useState(false)
  const [fiveHour, setFiveHour] = useState<UsageInfo>({ pct: 0, resetsAt: null })
  const [sevenDay, setSevenDay] = useState<UsageInfo>({ pct: 0, resetsAt: null })
  const [loading, setLoading] = useState(false)

  const fiveCountdown = useCountdown(fiveHour.resetsAt)
  const sevenCountdown = useCountdown(sevenDay.resetsAt)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/cc-usage')
      if (res.ok) {
        const d = await res.json()
        setFiveHour(d.fiveHour)
        setSevenDay(d.sevenDay)
      }
    } catch { /* ignore */ } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh, refreshTick])

  // Auto-refresh every 60s (matches status line cache TTL)
  useEffect(() => {
    const id = setInterval(refresh, 60_000)
    return () => clearInterval(id)
  }, [refresh])

  const mainPct = fiveHour.pct
  const hasData = mainPct > 0 || sevenDay.pct > 0

  return (
    <div className="fixed bottom-4 left-4 z-40 flex flex-col items-start gap-2">
      {open && (
        <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl w-52 overflow-hidden mb-1">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-800">
            <span className="text-xs">📊</span>
            <span className="text-white text-xs font-semibold flex-1">用量監控</span>
            <button onClick={refresh} className="text-gray-600 hover:text-gray-400 text-xs px-1" title="重整">↻</button>
            <button onClick={() => setOpen(false)} className="text-gray-600 hover:text-gray-400 text-xs px-1">✕</button>
          </div>

          {loading && !hasData ? (
            <p className="text-gray-600 text-xs text-center py-4 animate-pulse">讀取中…</p>
          ) : !hasData ? (
            <p className="text-gray-600 text-xs text-center py-4">無資料</p>
          ) : (
            <div className="px-3 py-3 space-y-3">
              {/* 5-hour */}
              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <span className="text-gray-500 text-xs">近5小時</span>
                  <span className={`text-sm font-bold tabular-nums ${pctColor(fiveHour.pct)}`}>
                    {fiveHour.pct}%
                  </span>
                </div>
                <ProgressBar pct={fiveHour.pct} />
                {fiveCountdown && (
                  <p className="text-gray-700 text-xs mt-1 text-right">{fiveCountdown} 重置</p>
                )}
              </div>

              {/* 7-day */}
              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <span className="text-gray-500 text-xs">本週</span>
                  <span className={`text-sm font-bold tabular-nums ${pctColor(sevenDay.pct)}`}>
                    {sevenDay.pct}%
                  </span>
                </div>
                <ProgressBar pct={sevenDay.pct} />
                {sevenCountdown && (
                  <p className="text-gray-700 text-xs mt-1 text-right">{sevenCountdown} 重置</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <button
        onClick={() => setOpen(v => !v)}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium shadow-lg transition-all ${
          open
            ? 'bg-gray-800 border-gray-600 text-gray-300'
            : 'bg-gray-900/90 border-gray-700 text-gray-500 hover:text-gray-300 hover:border-gray-600'
        }`}
      >
        <span>📊</span>
        {hasData ? (
          <span className={`font-mono font-bold ${pctColor(mainPct)}`}>{mainPct}%</span>
        ) : (
          <span>用量</span>
        )}
      </button>
    </div>
  )
}
