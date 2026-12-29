/** Barrinhas de contexto; `active` marca a que o texto comenta. */
export function Spark({
  values,
  active,
  color,
}: {
  values: number[]
  active?: number
  color: string
}) {
  const top = Math.max(...values, 1)
  const w = 100 / Math.max(1, values.length)
  return (
    <svg
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      aria-hidden
      className="block h-11 w-full"
    >
      {values.map((v, i) => {
        const h = Math.max(v > 0 ? 2 : 1, (v / top) * 40)
        return (
          <rect
            key={i}
            x={i * w + w * 0.16}
            y={40 - h}
            width={w * 0.68}
            height={h}
            rx={1}
            fill={
              i === (active ?? values.length - 1)
                ? color
                : `color-mix(in oklab, ${color} 32%, var(--muted))`
            }
          />
        )
      })}
    </svg>
  )
}
