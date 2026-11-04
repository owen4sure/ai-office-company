'use client'

import { useState } from 'react'
import { Check, Inbox, MessageSquareText, Send, X } from 'lucide-react'
import { engineApi, type DecisionView } from './api'
import { relativeTime } from './time'
import { Card, CardHeader, EmptyState, inputCls } from './ui'

const KIND_NAMES: Record<string, string> = {
  plan_approval: '計畫簽核',
  milestone_approval: '里程碑驗收',
  planning_failed: '規劃失敗',
  requirements_questions: '需求訪談',
  spec_approval: '規格簽核',
}

/** Parse the questions the PM wrote into the decision body ("1. …\n2. …"). */
function parseQuestions(body: string): string[] {
  return body
    .split('\n')
    .map((line) => line.replace(/^\s*\d+\.\s*/, '').trim())
    .filter(Boolean)
}

export function DecisionInbox({
  decisions,
  onResolved,
}: {
  decisions: DecisionView[]
  onResolved: () => void
}) {
  // Optimistic: hide resolved cards immediately; the poll re-syncs truth.
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const visible = decisions.filter((d) => !hidden.has(d.id))

  const hide = (id: string) => setHidden((prev) => new Set(prev).add(id))
  const unhide = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })

  const resolve = async (id: string, approve: boolean, note?: string) => {
    hide(id)
    try {
      await engineApi.resolveDecision(id, approve, note)
    } catch {
      unhide(id)
    }
    onResolved()
  }

  return (
    <Card>
      <CardHeader
        title="決策收件匣"
        right={
          visible.length > 0 ? (
            <span className="tnum rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
              {visible.length} 件待批
            </span>
          ) : undefined
        }
      />
      {visible.length === 0 ? (
        <EmptyState
          icon={<Inbox size={16} />}
          title="沒有待決事項"
          hint="公司自主運轉中。需要你拍板的方向性決策、PM 的需求問題、規格簽核會出現在這裡。"
        />
      ) : (
        <div className="space-y-2.5 p-3">
          {visible.map((decision) => {
            const head = (
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] font-medium uppercase tracking-wider text-amber-400/90">
                  {KIND_NAMES[decision.kind] ?? decision.kind}
                </span>
                <span className="text-[10px] text-zinc-600">{relativeTime(decision.ts)}</span>
              </div>
            )
            if (decision.kind === 'requirements_questions' && decision.project_id) {
              return (
                <div key={decision.id} className="db-pop rounded-md border border-sky-400/[0.2] bg-sky-400/[0.04] p-3">
                  {head}
                  <div className="text-[12px] font-medium leading-snug text-zinc-200">{decision.title}</div>
                  <AnswerForm
                    projectId={decision.project_id}
                    questions={parseQuestions(decision.body)}
                    onSubmitted={() => {
                      hide(decision.id)
                      onResolved()
                    }}
                  />
                </div>
              )
            }
            if (decision.kind === 'spec_approval') {
              return (
                <div key={decision.id} className="db-pop rounded-md border border-amber-400/[0.2] bg-amber-400/[0.04] p-3">
                  {head}
                  <div className="text-[12px] font-medium leading-snug text-zinc-200">{decision.title}</div>
                  <pre className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded bg-black/25 p-2.5 text-[11px] leading-relaxed text-zinc-300">
                    {decision.body}
                  </pre>
                  <SpecActions decision={decision} onResolve={resolve} />
                </div>
              )
            }
            return (
              <div key={decision.id} className="db-pop rounded-md border border-amber-400/[0.18] bg-amber-400/[0.04] p-3">
                {head}
                <div className="text-[12px] font-medium leading-snug text-zinc-200">{decision.title}</div>
                {decision.body && (
                  <details className="mt-1.5">
                    <summary className="cursor-pointer text-[11px] text-zinc-500 transition-colors hover:text-zinc-300">
                      查看內容
                    </summary>
                    <pre className="mt-1.5 max-h-44 overflow-y-auto whitespace-pre-wrap rounded bg-black/25 p-2 text-[11px] leading-relaxed text-zinc-400">
                      {decision.body}
                    </pre>
                  </details>
                )}
                <div className="mt-2.5 flex gap-2">
                  <button
                    onClick={() => resolve(decision.id, true)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-emerald-600/90 px-2 py-1.5 text-[11px] font-medium text-white transition-all hover:bg-emerald-500 active:scale-[0.98]"
                  >
                    <Check size={12} strokeWidth={2.5} /> 核准
                  </button>
                  <button
                    onClick={() => resolve(decision.id, false)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-red-400/25 px-2 py-1.5 text-[11px] text-red-300 transition-all hover:bg-red-500/10 active:scale-[0.98]"
                  >
                    <X size={12} strokeWidth={2.5} /> 駁回
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

function AnswerForm({
  projectId,
  questions,
  onSubmitted,
}: {
  projectId: string
  questions: string[]
  onSubmitted: () => void
}) {
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ''))
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      await engineApi.answerProjectQuestions(projectId, answers)
      onSubmitted()
    } catch {
      setBusy(false)
    }
  }

  return (
    <div className="mt-2 space-y-2.5">
      {questions.map((q, i) => (
        <div key={i}>
          <p className="mb-1 text-[11px] text-zinc-400">
            <span className="text-sky-300/80">Q{i + 1}.</span> {q}
          </p>
          <textarea
            value={answers[i] ?? ''}
            onChange={(e) => setAnswers((prev) => prev.map((a, j) => (j === i ? e.target.value : a)))}
            rows={2}
            placeholder="你的回答…"
            className={`${inputCls} w-full resize-none text-[12px]`}
          />
        </div>
      ))}
      <button
        onClick={submit}
        disabled={busy}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#5e6ad2] px-2 py-1.5 text-[11px] font-medium text-white transition-all hover:bg-[#6b77e0] active:scale-[0.98] disabled:opacity-40"
      >
        <Send size={12} /> {busy ? '送出中…' : '送出回答,PM 繼續'}
      </button>
    </div>
  )
}

function SpecActions({
  decision,
  onResolve,
}: {
  decision: DecisionView
  onResolve: (id: string, approve: boolean, note?: string) => void
}) {
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')

  if (rejecting) {
    return (
      <div className="mt-2.5 space-y-2">
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          autoFocus
          placeholder="要改什麼?PM 會據此修訂規格…"
          className={`${inputCls} w-full resize-none text-[12px]`}
        />
        <div className="flex gap-2">
          <button
            onClick={() => onResolve(decision.id, false, note.trim() || undefined)}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-red-400/25 px-2 py-1.5 text-[11px] text-red-300 hover:bg-red-500/10"
          >
            <MessageSquareText size={12} /> 送回修改
          </button>
          <button
            onClick={() => setRejecting(false)}
            className="rounded-md border border-white/[0.09] px-2 py-1.5 text-[11px] text-zinc-400 hover:bg-white/[0.05]"
          >
            取消
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-2.5 flex gap-2">
      <button
        onClick={() => onResolve(decision.id, true)}
        className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-emerald-600/90 px-2 py-1.5 text-[11px] font-medium text-white transition-all hover:bg-emerald-500 active:scale-[0.98]"
      >
        <Check size={12} strokeWidth={2.5} /> 簽核,開始規劃
      </button>
      <button
        onClick={() => setRejecting(true)}
        className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-amber-400/25 px-2 py-1.5 text-[11px] text-amber-300 transition-all hover:bg-amber-500/10 active:scale-[0.98]"
      >
        <X size={12} strokeWidth={2.5} /> 要修改
      </button>
    </div>
  )
}
