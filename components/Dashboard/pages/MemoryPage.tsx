'use client'

import { useEffect, useMemo, useState } from 'react'
import { Brain, FolderOpen } from 'lucide-react'
import { engineApi, type EmployeeView, type MemoryRow } from '../api'
import { avatarUrl } from '../avatar'
import { relativeTime } from '../time'
import { Card, CardHeader, Chip, EmptyState, ghostBtn } from '../ui'

const WIKI_PATH = '~/.ai-office/wiki'

export function MemoryPage({ employees }: { employees: EmployeeView[] }) {
  const [memories, setMemories] = useState<MemoryRow[] | null>(null)
  const [owner, setOwner] = useState<string>('all')

  useEffect(() => {
    let alive = true
    const load = () => {
      engineApi
        .memories()
        .then((r) => alive && setMemories(r.memories))
        .catch(() => null)
    }
    load()
    const timer = setInterval(load, 10_000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  const nameOf = useMemo(() => {
    const map = new Map(employees.map((e) => [e.role, e.displayName]))
    return (role: string) => map.get(role) ?? role
  }, [employees])

  const owners = useMemo(() => {
    const set = new Set((memories ?? []).map((m) => m.owner))
    return Array.from(set)
  }, [memories])

  const filtered = (memories ?? []).filter((m) => owner === 'all' || m.owner === owner)

  return (
    <Card>
      <CardHeader
        title="員工記憶"
        hint="QA 通過後由小記抽出的教訓,之後的任務會自動檢索注入;每小時同步成 Markdown 筆記本"
        right={
          <div className="flex items-center gap-2">
            {owners.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <Chip active={owner === 'all'} onClick={() => setOwner('all')} count={memories?.length ?? 0}>
                  全部
                </Chip>
                {owners.map((o) => (
                  <Chip
                    key={o}
                    active={owner === o}
                    onClick={() => setOwner(o)}
                    count={(memories ?? []).filter((m) => m.owner === o).length}
                  >
                    {nameOf(o)}
                  </Chip>
                ))}
              </div>
            )}
            <button
              onClick={() => fetch(`/api/open-dir?path=${encodeURIComponent(WIKI_PATH)}`)}
              className={ghostBtn}
              title="用 Finder 開啟記憶筆記本資料夾(純文字 Markdown,不需要裝任何軟體)"
            >
              <FolderOpen size={13} />
              開啟筆記本
            </button>
          </div>
        }
      />
      {memories === null ? (
        <p className="py-12 text-center text-[12px] text-zinc-600">載入中…</p>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Brain size={16} />}
          title="還沒有記憶"
          hint="員工完成任務並通過驗收後,會自動萃取教訓存進來——公司會越用越聰明。"
        />
      ) : (
        <div className="divide-y divide-white/[0.05]">
          {filtered.map((memory) => (
            <div key={memory.id} className="flex items-start gap-3 px-4 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={avatarUrl(memory.owner, 32)}
                alt=""
                width={22}
                height={22}
                className="mt-0.5 shrink-0 rounded-full ring-1 ring-white/10"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] leading-relaxed text-zinc-300">{memory.content}</p>
                <div className="mt-1.5 flex items-center gap-3 text-[10px] text-zinc-600">
                  <span>{nameOf(memory.owner)}</span>
                  <span className="rounded border border-white/[0.07] px-1 py-px">
                    {memory.tier === 'individual' ? '個人' : memory.tier}
                  </span>
                  <span className="flex items-center gap-1.5">
                    信心
                    <span className="inline-block h-1 w-12 overflow-hidden rounded-full bg-white/[0.08] align-middle">
                      <span
                        className="block h-full rounded-full bg-[#7c86ff]"
                        style={{ width: `${Math.round(memory.confidence * 100)}%` }}
                      />
                    </span>
                    <span className="tnum">{Math.round(memory.confidence * 100)}%</span>
                  </span>
                  <span className="ml-auto">{relativeTime(memory.created_at)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
