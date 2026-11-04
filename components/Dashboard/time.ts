/** Time / number formatting helpers (Asia/Taipei, tabular-nums friendly). */

export function relativeTime(iso: string, now = Date.now()): string {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return '—'
  const sec = Math.round((now - t) / 1000)
  if (sec < 45) return '剛剛'
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} 分鐘前`
  if (sec < 86400) return `${Math.round(sec / 3600)} 小時前`
  if (sec < 86400 * 7) return `${Math.round(sec / 86400)} 天前`
  return new Date(t).toLocaleDateString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    timeZone: 'Asia/Taipei',
  })
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Taipei',
  })
}

export function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '—'
  if (sec < 60) return `${Math.round(sec)}s`
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`
  return `${Math.floor(sec / 3600)}h ${Math.round((sec % 3600) / 60)}m`
}

export function fmtMoney(usd: number, digits = 2): string {
  if (!Number.isFinite(usd)) return '$0.00'
  if (usd > 0 && usd < 0.01) return '<$0.01'
  return `$${usd.toFixed(digits)}`
}

export function fmtUptime(sec: number): string {
  if (sec < 3600) return `${Math.floor(sec / 60)} 分鐘`
  if (sec < 86400) return `${Math.floor(sec / 3600)} 小時 ${Math.floor((sec % 3600) / 60)} 分`
  return `${Math.floor(sec / 86400)} 天 ${Math.floor((sec % 86400) / 3600)} 小時`
}

/** "MM/DD" label for a YYYY-MM-DD day string. */
export function dayLabel(day: string): string {
  const parts = day.split('-')
  return parts.length === 3 ? `${Number(parts[1])}/${Number(parts[2])}` : day
}
