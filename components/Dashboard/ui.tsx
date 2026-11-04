'use client'

import type { ReactNode } from 'react'
import type { StatusMeta } from './statusMeta'

/** Shared visual primitives — one place for spacing / borders / radii so the
 *  whole dashboard reads as a single system. Presentation only. */

export const cardCls =
  'rounded-lg border border-white/[0.07] bg-[#111114]'

export const hoverCls =
  'transition-colors duration-150 hover:border-white/[0.14] hover:bg-[#141419]'

export const inputCls =
  'rounded-md border border-white/[0.09] bg-white/[0.03] px-3 py-2 text-[13px] text-[--db-text] outline-none placeholder:text-zinc-600 transition-colors focus:border-[#7c86ff66] focus:bg-white/[0.04]'

export const primaryBtn =
  'inline-flex items-center gap-1.5 rounded-md bg-[#5e6ad2] px-3 py-1.5 text-[12px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-all duration-150 hover:bg-[#6b77e0] active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none'

export const ghostBtn =
  'inline-flex items-center gap-1.5 rounded-md border border-white/[0.09] px-3 py-1.5 text-[12px] text-zinc-400 transition-colors duration-150 hover:border-white/[0.16] hover:text-zinc-200 hover:bg-white/[0.04] active:scale-[0.98]'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`${cardCls} ${className}`}>{children}</section>
}

export function CardHeader({
  title,
  hint,
  right,
}: {
  title: string
  hint?: string
  right?: ReactNode
}) {
  return (
    <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
      <div className="flex items-baseline gap-2">
        <h2 className="text-[12px] font-semibold tracking-wide text-zinc-300">{title}</h2>
        {hint && <span className="text-[11px] text-zinc-600">{hint}</span>}
      </div>
      {right}
    </div>
  )
}

export function StatusPill({ meta }: { meta: StatusMeta }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      <span className={`text-[11px] ${meta.text}`}>{meta.label}</span>
    </span>
  )
}

export function Chip({
  active,
  onClick,
  children,
  count,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  count?: number
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors duration-150 ${
        active
          ? 'border-[#7c86ff55] bg-[#7c86ff1a] text-[#aab2ff]'
          : 'border-white/[0.08] text-zinc-500 hover:border-white/[0.16] hover:text-zinc-300'
      }`}
    >
      {children}
      {typeof count === 'number' && (
        <span className={`tnum text-[10px] ${active ? 'text-[#8b93ff]' : 'text-zinc-600'}`}>{count}</span>
      )}
    </button>
  )
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon: ReactNode
  title: string
  hint?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03] text-zinc-500">
        {icon}
      </div>
      <p className="mt-1 text-[13px] font-medium text-zinc-300">{title}</p>
      {hint && <p className="max-w-[320px] text-[12px] leading-relaxed text-zinc-600">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-white/[0.12] bg-white/[0.05] px-1.5 py-0.5 font-sans text-[10px] text-zinc-400">
      {children}
    </kbd>
  )
}
