'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import {
  engineApi,
  type DecisionView,
  type OfficeEvent,
  type Overview,
  type Stats,
} from './api'
import { Sidebar, type PageKey } from './Sidebar'
import { CommandPalette } from './CommandPalette'
import { OverviewPage } from './pages/OverviewPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { TasksPage } from './pages/TasksPage'
import { EmployeesPage } from './pages/EmployeesPage'
import { AdvisorPage } from './pages/AdvisorPage'
import { MemoryPage } from './pages/MemoryPage'
import { FilesPage } from './pages/FilesPage'
import { SettingsPage } from './pages/SettingsPage'
import { DmDrawer } from './DmDrawer'
import { GlobalDrop } from './GlobalDrop'
import { NewProjectModal } from './NewProjectModal'
import { ProjectDetail } from './ProjectDetail'
import { Kbd, primaryBtn } from './ui'
import { fmtMoney } from './time'

const POLL_MS = 2500
const FEED_CAP = 150

const PAGE_TITLES: Record<PageKey, { title: string; subtitle: string }> = {
  overview: { title: '總覽', subtitle: '公司今天的脈搏' },
  projects: { title: '專案', subtitle: '交辦、簽核、驗收' },
  tasks: { title: '任務', subtitle: '每一件事的狀態、成本與耗時' },
  employees: { title: '員工', subtitle: '9 位固定編制,點卡片可私訊' },
  advisor: { title: '監工', subtitle: '阿督綜觀全局,跟你討論匯報' },
  memory: { title: '記憶', subtitle: '員工從工作裡學到的教訓' },
  files: { title: '檔案', subtitle: '上傳收件匣、專案檔案——看得到、改得動、刪得掉' },
  settings: { title: '設定', subtitle: '引擎狀態與系統資訊' },
}

export default function BossDashboard() {
  const [page, setPage] = useState<PageKey>('overview')
  const [overview, setOverview] = useState<Overview | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [decisions, setDecisions] = useState<DecisionView[]>([])
  const [feed, setFeed] = useState<OfficeEvent[]>([])
  const [engineDown, setEngineDown] = useState(false)
  const [dmRole, setDmRole] = useState<string | null>(null)
  const [showNewProject, setShowNewProject] = useState(false)
  const [detailProjectId, setDetailProjectId] = useState<string | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const lastEventId = useRef(-1)

  const poll = useCallback(async () => {
    try {
      const ov = await engineApi.overview()
      // First load: only backfill the most recent ~100 events, not history.
      if (lastEventId.current < 0) {
        lastEventId.current = Math.max(0, ov.latestEventId - 100)
      }
      const [dec, ev, st] = await Promise.all([
        engineApi.decisions(),
        engineApi.events(lastEventId.current),
        engineApi.stats(),
      ])
      setOverview(ov)
      setDecisions(dec.decisions)
      setStats(st)
      if (ev.events.length > 0) {
        lastEventId.current = ev.events[ev.events.length - 1]!.id
        setFeed((prev) => [...prev, ...ev.events].slice(-FEED_CAP))
      }
      setEngineDown(false)
    } catch {
      setEngineDown(true)
    }
  }, [])

  useEffect(() => {
    void poll()
    const timer = setInterval(() => void poll(), POLL_MS)
    return () => clearInterval(timer)
  }, [poll])

  // Global ⌘K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const header = PAGE_TITLES[page]
  const employees = overview?.employees ?? []
  const projects = overview?.projects ?? []
  const workingCount = employees.filter((e) => e.state === 'working').length

  return (
    <div className="db-root min-h-screen">
      <Sidebar
        page={page}
        onNavigate={setPage}
        onOpenPalette={() => setPaletteOpen(true)}
        engineDown={engineDown}
        pendingDecisions={overview?.pendingDecisions ?? 0}
        workingCount={workingCount}
      />

      <div className="ml-[216px]">
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-white/[0.06] bg-[#09090b]/85 px-6 backdrop-blur-md">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-[14px] font-semibold text-zinc-100">{header.title}</h1>
            <span className="text-[11px] text-zinc-600">{header.subtitle}</span>
          </div>
          <div className="flex items-center gap-3">
            {engineDown && (
              <span className="rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] text-red-300">
                引擎離線 — 檢查 com.aioffice.engine
              </span>
            )}
            <span className="hidden items-center gap-1.5 text-[11px] text-zinc-600 md:flex">
              今日 <span className="tnum text-zinc-400">{fmtMoney(overview?.todayCostUsd ?? 0, 3)}</span>
            </span>
            <span className="hidden items-center gap-1 text-[11px] text-zinc-700 lg:flex">
              <Kbd>⌘K</Kbd> 指令
            </span>
            <button onClick={() => setShowNewProject(true)} className={primaryBtn}>
              <Plus size={13} strokeWidth={2.5} /> 交辦專案
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-[1240px] px-6 py-5">
          {page === 'overview' && (
            <OverviewPage
              overview={overview}
              stats={stats}
              decisions={decisions}
              feed={feed}
              onResolved={poll}
              onOpenProject={setDetailProjectId}
              onNewProject={() => setShowNewProject(true)}
              onGoTasks={() => setPage('tasks')}
            />
          )}
          {page === 'projects' && (
            <ProjectsPage
              projects={projects}
              onChanged={poll}
              onOpenProject={setDetailProjectId}
              onNewProject={() => setShowNewProject(true)}
            />
          )}
          {page === 'tasks' && <TasksPage employees={employees} />}
          {page === 'employees' && (
            <EmployeesPage employees={employees} feed={feed} onDm={setDmRole} />
          )}
          {page === 'advisor' && <AdvisorPage />}
          {page === 'memory' && <MemoryPage employees={employees} />}
          {page === 'files' && <FilesPage />}
          {page === 'settings' && <SettingsPage />}
        </main>
      </div>

      <GlobalDrop employees={employees} projects={projects} onUploaded={poll} />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        projects={projects}
        employees={employees}
        onNavigate={setPage}
        onNewProject={() => setShowNewProject(true)}
        onDm={setDmRole}
        onOpenProject={(id) => {
          setPage('projects')
          setDetailProjectId(id)
        }}
      />

      {dmRole && (
        <DmDrawer
          role={dmRole}
          displayName={employees.find((e) => e.role === dmRole)?.displayName ?? dmRole}
          onClose={() => setDmRole(null)}
        />
      )}
      {showNewProject && (
        <NewProjectModal onClose={() => setShowNewProject(false)} onCreated={poll} />
      )}
      {detailProjectId && (
        <ProjectDetail projectId={detailProjectId} onClose={() => setDetailProjectId(null)} />
      )}
    </div>
  )
}
