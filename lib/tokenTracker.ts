import { TokenRecord } from '@/types'

const STORAGE_KEY = 'ai-office-token-usage'
const FIVE_HOURS = 5 * 60 * 60 * 1000
const ONE_WEEK = 7 * 24 * 60 * 60 * 1000
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000

export interface TokenStats {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  totalTokens: number
  costUsd: number
  taskCount: number
}

export function saveTokenRecord(record: TokenRecord): void {
  const records = loadTokenRecords()
  const cutoff = Date.now() - THIRTY_DAYS
  const updated = [...records.filter(r => r.timestamp > cutoff), record]
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
}

export function loadTokenRecords(): TokenRecord[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
  } catch {
    return []
  }
}

export function get5HourStats(): TokenStats {
  const cutoff = Date.now() - FIVE_HOURS
  return aggregate(loadTokenRecords().filter(r => r.timestamp > cutoff))
}

export function getWeeklyStats(): TokenStats {
  const cutoff = Date.now() - ONE_WEEK
  return aggregate(loadTokenRecords().filter(r => r.timestamp > cutoff))
}

/** Returns the timestamp when the oldest record in the current 5h window will expire */
export function getWindowResetTime(): number | null {
  const cutoff = Date.now() - FIVE_HOURS
  const records = loadTokenRecords().filter(r => r.timestamp > cutoff)
  if (records.length === 0) return null
  return Math.min(...records.map(r => r.timestamp)) + FIVE_HOURS
}

function aggregate(records: TokenRecord[]): TokenStats {
  return records.reduce(
    (acc, r) => ({
      inputTokens: acc.inputTokens + r.inputTokens,
      outputTokens: acc.outputTokens + r.outputTokens,
      cacheReadTokens: acc.cacheReadTokens + r.cacheReadTokens,
      totalTokens: acc.totalTokens + r.inputTokens + r.outputTokens,
      costUsd: acc.costUsd + r.costUsd,
      taskCount: acc.taskCount + 1,
    }),
    { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, totalTokens: 0, costUsd: 0, taskCount: 0 }
  )
}
