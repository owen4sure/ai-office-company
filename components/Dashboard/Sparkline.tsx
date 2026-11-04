'use client'

/** Pure-SVG mini bar chart for stat cards. No chart library — 7 bars max. */
export function SparkBars({
  values,
  width = 96,
  height = 28,
  color = '#7c86ff',
}: {
  values: number[]
  width?: number
  height?: number
  color?: string
}) {
  const n = values.length
  if (n === 0) return null
  const max = Math.max(...values, 1e-9)
  const gap = 3
  const barW = (width - gap * (n - 1)) / n
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      {values.map((v, i) => {
        const h = Math.max(2, (v / max) * (height - 2))
        const isLast = i === n - 1
        return (
          <rect
            key={i}
            x={i * (barW + gap)}
            y={height - h}
            width={barW}
            height={h}
            rx={1.5}
            fill={color}
            opacity={v <= 0 ? 0.12 : isLast ? 0.95 : 0.38}
          />
        )
      })}
    </svg>
  )
}
