import { NextResponse } from 'next/server'
import fs from 'fs'
import { execSync } from 'child_process'

const CACHE_FILE = '/tmp/claude-usage-cache.json'
const CACHE_MAX_AGE_MS = 5 * 60_000  // 5 minutes — reduces API calls

interface UsageData {
  five_hour: { utilization: number; resets_at: string } | null
  seven_day: { utilization: number; resets_at: string } | null
}

function readCache(allowStale = false): UsageData | null {
  try {
    const stat = fs.statSync(CACHE_FILE)
    const ageMs = Date.now() - stat.mtimeMs
    if (!allowStale && ageMs > CACHE_MAX_AGE_MS) return null
    const data = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8')) as UsageData
    // Only return if it looks like valid usage data (not an error response)
    if (data.five_hour !== undefined || data.seven_day !== undefined) return data
    return null
  } catch {
    return null
  }
}

async function fetchFromApi(): Promise<UsageData | null> {
  try {
    const tokenJson = execSync(
      'security find-generic-password -s "Claude Code-credentials" -w',
      { timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }
    ).toString().trim()
    const token = JSON.parse(tokenJson)?.claudeAiOauth?.accessToken
    if (!token) return null

    // Use native fetch instead of shell curl — no injection risk, cleaner
    const res = await fetch('https://api.anthropic.com/api/oauth/usage', {
      headers: {
        'Authorization': `Bearer ${token}`,
        'anthropic-beta': 'oauth-2025-04-20',
        'User-Agent': 'claude-code/2.1.34',
      },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return null

    const data = await res.json()
    if (data.error) return null

    fs.writeFileSync(CACHE_FILE, JSON.stringify(data))
    return data as UsageData
  } catch {
    return null
  }
}

/** Internal query for use by other server modules (no HTTP round-trip) */
export async function fetchUsageInternal(): Promise<{ fiveHourPct: number; fiveHourResetsAt: string | null } | null> {
  const data = readCache() ?? await fetchFromApi()
  if (!data) return null
  return {
    fiveHourPct: Math.round(data.five_hour?.utilization ?? 0),
    fiveHourResetsAt: data.five_hour?.resets_at ?? null,
  }
}

export async function GET() {
  // 1. Fresh cache
  const fresh = readCache()
  if (fresh) return respond(fresh)

  // 2. Try live API
  const live = await fetchFromApi()
  if (live) return respond(live)

  // 3. Fallback to stale cache (rate limited or network error)
  const stale = readCache(true)
  if (stale) return respond(stale, true)

  return NextResponse.json({ error: 'unavailable' }, { status: 503 })
}

function respond(data: UsageData, stale = false) {
  return NextResponse.json({
    fiveHour: {
      pct: Math.round(data.five_hour?.utilization ?? 0),
      resetsAt: data.five_hour?.resets_at ?? null,
    },
    sevenDay: {
      pct: Math.round(data.seven_day?.utilization ?? 0),
      resetsAt: data.seven_day?.resets_at ?? null,
    },
    stale,
  })
}
