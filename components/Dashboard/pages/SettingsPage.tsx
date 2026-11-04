'use client'

import { useEffect, useState } from 'react'
import { engineApi, type EngineHealth, type Stats } from '../api'
import { fmtMoney, fmtUptime } from '../time'
import { Card, CardHeader, Kbd } from '../ui'

/** Read-only system panel — the engine owns all real configuration. */
export function SettingsPage() {
  const [health, setHealth] = useState<EngineHealth | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const [h, s] = await Promise.all([engineApi.health(), engineApi.stats()])
        if (alive) {
          setHealth(h)
          setStats(s)
          setError(false)
        }
      } catch {
        if (alive) setError(true)
      }
    }
    void load()
    const timer = setInterval(() => void load(), 5000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  const totalTasks = Object.values(health?.tasksByStatus ?? {}).reduce((a, b) => a + b, 0)

  return (
    <div className="grid max-w-[760px] grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <CardHeader title="引擎狀態" />
        <dl className="space-y-0 divide-y divide-white/[0.05]">
          <Row label="狀態">
            {error ? (
              <span className="text-red-300">離線</span>
            ) : (
              <span className="flex items-center gap-1.5 text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> 運轉中
              </span>
            )}
          </Row>
          <Row label="版本">
            <span className="tnum">{health?.version ?? '—'}</span>
          </Row>
          <Row label="連續運轉">
            <span className="tnum">{health ? fmtUptime(health.uptimeSec) : '—'}</span>
          </Row>
          <Row label="資料庫">
            <span className="tnum text-[11px]">~/.ai-office/office.db</span>
          </Row>
          <Row label="API 埠">
            <span className="tnum">8890(/engine 代理)</span>
          </Row>
          <Row label="常駐方式">
            <span className="text-[11px]">launchd · com.aioffice.engine</span>
          </Row>
        </dl>
      </Card>

      <Card>
        <CardHeader title="累計統計" />
        <dl className="divide-y divide-white/[0.05]">
          <Row label="累計花費">
            <span className="tnum">{fmtMoney(stats?.totalCostUsd ?? 0, 3)}</span>
          </Row>
          <Row label="完成任務數">
            <span className="tnum">{stats?.totalDoneTasks ?? 0}</span>
          </Row>
          <Row label="任務總數">
            <span className="tnum">{totalTasks}</span>
          </Row>
          <Row label="活躍記憶">
            <span className="tnum">{stats?.activeMemories ?? 0} 條</span>
          </Row>
          <Row label="畫面更新頻率">
            <span className="tnum">每 2.5 秒輪詢</span>
          </Row>
        </dl>
      </Card>

      <Card className="md:col-span-2">
        <CardHeader title="快捷鍵" />
        <div className="flex flex-wrap gap-x-8 gap-y-2 px-4 py-3 text-[12px] text-zinc-400">
          <span className="flex items-center gap-2">
            <Kbd>⌘K</Kbd> 指令列(搜專案 / 員工 / 動作)
          </span>
          <span className="flex items-center gap-2">
            <Kbd>esc</Kbd> 關閉視窗
          </span>
          <span className="flex items-center gap-2">
            <Kbd>Enter</Kbd> DM 送出訊息
          </span>
        </div>
      </Card>

      <p className="text-[11px] leading-relaxed text-zinc-700 md:col-span-2">
        信任檔位、優先級等營運設定在交辦專案時指定;引擎的行為設定(模型路由、上限)由
        engine/ 管理——儀表板是純呈現層,不藏業務邏輯。舊版介面保留在 /v1。
      </p>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-4 py-2.5">
      <dt className="text-[11px] text-zinc-500">{label}</dt>
      <dd className="text-[12px] text-zinc-300">{children}</dd>
    </div>
  )
}
