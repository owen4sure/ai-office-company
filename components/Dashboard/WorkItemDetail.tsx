'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, RotateCcw, Scale, Send, X, XCircle } from 'lucide-react'
import { engineApi, isWaitingOnBoss, type ThreadItem, type TaskThreadView } from './api'
import { avatarUrl } from './avatar'
import { taskStatus } from './statusMeta'
import { relativeTime } from './time'
import { ghostBtn, inputCls, primaryBtn, StatusPill } from './ui'

/** Legal boss-driven moves per status — mirrors the engine's humanTargets so
 *  we only show buttons the state machine will accept. */
const ACTIONS: Record<string, Array<{ to: string; label: string; icon: React.ReactNode; tone: 'ok' | 'warn' | 'danger' }>> = {
  review: [
    { to: 'done', label: '放行 · 驗收通過', icon: <CheckCircle2 size={13} />, tone: 'ok' },
    { to: 'cancelled', label: '取消', icon: <XCircle size={13} />, tone: 'danger' },
  ],
  rejected: [
    { to: 'queued', label: '重排 · 重做一次', icon: <RotateCcw size={13} />, tone: 'ok' },
    { to: 'review', label: '送仲裁', icon: <Scale size={13} />, tone: 'warn' },
    { to: 'cancelled', label: '取消', icon: <XCircle size={13} />, tone: 'danger' },
  ],
  failed: [
    { to: 'queued', label: '重排 · 再試一次', icon: <RotateCcw size={13} />, tone: 'ok' },
    { to: 'cancelled', label: '取消', icon: <XCircle size={13} />, tone: 'danger' },
  ],
  dead_letter: [
    { to: 'queued', label: '救回 · 重排', icon: <RotateCcw size={13} />, tone: 'ok' },
    { to: 'cancelled', label: '取消', icon: <XCircle size={13} />, tone: 'danger' },
  ],
  blocked: [
    { to: 'queued', label: '繼續 · 重排', icon: <RotateCcw size={13} />, tone: 'ok' },
    { to: 'cancelled', label: '取消', icon: <XCircle size={13} />, tone: 'danger' },
  ],
  draft: [{ to: 'cancelled', label: '取消', icon: <XCircle size={13} />, tone: 'danger' }],
  planned: [{ to: 'cancelled', label: '取消', icon: <XCircle size={13} />, tone: 'danger' }],
  queued: [{ to: 'cancelled', label: '取消', icon: <XCircle size={13} />, tone: 'danger' }],
  running: [{ to: 'cancelled', label: '取消', icon: <XCircle size={13} />, tone: 'danger' }],
}

const KIND_STYLE: Record<ThreadItem['kind'], { label: string; ring: string }> = {
  comment: { label: '', ring: 'ring-[#5e6ad2]/40' },
  ask: { label: '提問', ring: 'ring-amber-400/40' },
  said: { label: '', ring: 'ring-white/10' },
  qa: { label: 'QA', ring: 'ring-violet-400/40' },
  delivery: { label: '交付', ring: 'ring-emerald-400/40' },
  status: { label: '', ring: 'ring-white/10' },
  error: { label: '', ring: 'ring-red-400/40' },
}

export function WorkItemDetail({
  taskId,
  nameOf,
  onClose,
  onChanged,
}: {
  taskId: string | null
  nameOf: (role: string | null) => string
  onClose: () => void
  onChanged: () => void
}) {
  const [data, setData] = useState<TaskThreadView | null>(null)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    if (!taskId) return
    engineApi.taskThread(taskId).then(setData).catch(() => null)
  }, [taskId])

  useEffect(() => {
    setData(null)
    setComment('')
    load()
    if (!taskId) return
    const timer = setInterval(load, 4000)
    return () => clearInterval(timer)
  }, [taskId, load])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [data?.thread.length])

  if (!taskId) return null
  const task = data?.task
  const meta = task ? taskStatus(task.status) : null
  const actions = task ? ACTIONS[task.status] ?? [] : []

  async function submitComment() {
    const text = comment.trim()
    if (!text || busy || !taskId) return
    setBusy(true)
    try {
      await engineApi.commentOnTask(taskId, text)
      setComment('')
      load()
    } catch {
      setToast('留言失敗')
      setTimeout(() => setToast(null), 2500)
    } finally {
      setBusy(false)
    }
  }

  async function doAction(to: string) {
    if (busy || !taskId) return
    setBusy(true)
    try {
      await engineApi.setTaskStatus(taskId, to)
      load()
      onChanged()
    } catch {
      setToast('這個動作目前不能做(狀態不允許)')
      setTimeout(() => setToast(null), 2800)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex">
      <div className="flex-1 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="flex w-[min(560px,92vw)] flex-col border-l border-white/[0.08] bg-[#0e0e11] shadow-2xl">
        {/* header */}
        <div className="flex items-start gap-3 border-b border-white/[0.06] px-4 py-3">
          <div className="min-w-0 flex-1">
            {meta && <StatusPill meta={meta} />}
            <h2 className="mt-1 text-[14px] font-semibold leading-snug text-zinc-100">
              {task?.title ?? '載入中…'}
            </h2>
            {task?.project_name && <p className="mt-0.5 text-[11px] text-zinc-600">{task.project_name}</p>}
          </div>
          <button onClick={onClose} className="shrink-0 rounded p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200">
            <X size={16} />
          </button>
        </div>

        {/* meta row */}
        {task && (
          <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.06] px-4 py-2.5 text-[11px] text-zinc-500">
            <span className="flex items-center gap-1.5">
              {task.assignee_role ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={avatarUrl(task.assignee_role, 32)} alt="" width={16} height={16} className="rounded-full ring-1 ring-white/10" />
                  {nameOf(task.assignee_role)}
                </>
              ) : (
                '未指派'
              )}
            </span>
            {(task.description ?? '').length > 0 && <span className="text-zinc-700">·</span>}
          </div>
        )}

        {/* description / acceptance */}
        {task && (task.description || task.acceptance) && (
          <div className="max-h-[22%] overflow-y-auto border-b border-white/[0.06] px-4 py-3 text-[12px] leading-relaxed text-zinc-400">
            {task.description && <p className="whitespace-pre-wrap">{task.description}</p>}
            {task.acceptance && (
              <p className="mt-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5 text-[11px] text-zinc-500">
                <span className="text-zinc-400">驗收標準:</span> {task.acceptance}
              </p>
            )}
          </div>
        )}

        {/* waiting-on-you banner */}
        {task && isWaitingOnBoss(task) && (
          <div className="border-b border-amber-400/20 bg-amber-400/[0.06] px-4 py-2.5 text-[11px] text-amber-200">
            ⏳ <span className="font-medium">{nameOf(task.assignee_role)} 在等你回覆</span>
            {task.blocked_reason && <span className="text-amber-200/70"> — 「{task.blocked_reason}」</span>}
            <span className="text-amber-200/60">。在下方留言回覆,他就會帶著你的答覆繼續做。</span>
          </div>
        )}

        {/* thread */}
        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {!data ? (
            <p className="py-8 text-center text-[12px] text-zinc-600">載入討論串…</p>
          ) : data.thread.length === 0 ? (
            <p className="py-8 text-center text-[12px] text-zinc-600">還沒有討論。在下方留言,員工做這張卡時看得到。</p>
          ) : (
            data.thread.map((item, i) => <ThreadRow key={i} item={item} nameOf={nameOf} />)
          )}
        </div>

        {/* actions */}
        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-white/[0.06] px-4 py-2.5">
            {actions.map((a) => (
              <button
                key={a.to}
                onClick={() => doAction(a.to)}
                disabled={busy}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] transition-colors disabled:opacity-40 ${
                  a.tone === 'ok'
                    ? 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10'
                    : a.tone === 'warn'
                      ? 'border-amber-500/30 text-amber-300 hover:bg-amber-500/10'
                      : 'border-white/[0.09] text-zinc-400 hover:bg-white/[0.05]'
                }`}
              >
                {a.icon}
                {a.label}
              </button>
            ))}
          </div>
        )}

        {/* comment box */}
        <div className="flex items-end gap-2 border-t border-white/[0.06] px-4 py-3">
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                submitComment()
              }
            }}
            rows={2}
            placeholder="留言給員工…(⌘/Ctrl+Enter 送出)"
            className={`${inputCls} flex-1 resize-none`}
          />
          <button onClick={submitComment} disabled={busy || !comment.trim()} className={primaryBtn}>
            <Send size={13} />
          </button>
        </div>

        {toast && (
          <div className="absolute bottom-20 left-1/2 -translate-x-1/2 rounded-lg bg-red-900/90 px-3 py-1.5 text-[12px] text-red-200 shadow-lg">
            {toast}
          </div>
        )}
      </div>
    </div>
  )
}

function ThreadRow({ item, nameOf }: { item: ThreadItem; nameOf: (role: string | null) => string }) {
  const isBoss = item.author === 'boss'
  const isSystem = item.author === 'system'
  const style = KIND_STYLE[item.kind]

  if (isSystem || item.kind === 'status') {
    return (
      <div className="flex justify-center">
        <span className="rounded-full bg-white/[0.03] px-2.5 py-1 text-[10px] text-zinc-600">{item.text}</span>
      </div>
    )
  }

  return (
    <div className={`flex gap-2.5 ${isBoss ? 'flex-row-reverse' : ''}`}>
      {isBoss ? (
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#5e6ad2] text-[10px] font-semibold text-white">
          你
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl(item.author, 32)} alt="" width={24} height={24} className={`mt-0.5 h-6 w-6 shrink-0 rounded-full ring-1 ${style.ring}`} />
      )}
      <div className={`min-w-0 max-w-[82%] ${isBoss ? 'items-end text-right' : ''}`}>
        <div className={`flex items-center gap-1.5 text-[10px] text-zinc-600 ${isBoss ? 'justify-end' : ''}`}>
          <span>{isBoss ? '你' : nameOf(item.author)}</span>
          {style.label && <span className="rounded bg-white/[0.05] px-1 py-px text-zinc-500">{style.label}</span>}
        </div>
        <div
          className={`mt-1 inline-block whitespace-pre-wrap rounded-lg px-3 py-2 text-left text-[12px] leading-relaxed ${
            isBoss
              ? 'bg-[#5e6ad2] text-white'
              : item.kind === 'error'
                ? 'border border-red-500/20 bg-red-500/[0.06] text-red-200'
                : item.kind === 'delivery'
                  ? 'border border-emerald-500/20 bg-emerald-500/[0.05] text-emerald-100'
                  : item.kind === 'qa'
                    ? 'border border-violet-400/20 bg-violet-400/[0.05] text-violet-100'
                    : 'border border-white/[0.07] bg-white/[0.03] text-zinc-200'
          }`}
        >
          {item.text}
        </div>
      </div>
    </div>
  )
}
