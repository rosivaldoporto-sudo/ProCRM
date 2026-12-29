import { cn } from '@/lib/utils'

/** Número cujos algarismos giram até o novo valor. */
export function RollingNumber({
  value,
  className,
}: {
  value: number
  className?: string
}) {
  const text = Math.round(value).toLocaleString('pt-BR')
  const chars = [...text]
  return (
    <span role="img" aria-label={text} className={cn('flex h-[1.08em] overflow-hidden', className)}>
      {chars.map((c, i) => {
        // Contados da direita: a unidade continua a mesma coluna.
        const key = chars.length - i
        if (!/\d/.test(c)) {
          return (
            <span key={`s${key}`} aria-hidden className="leading-[1.08]">
              {c}
            </span>
          )
        }
        return (
          <span
            key={key}
            aria-hidden
            className="block h-[1.08em] w-[0.66em] overflow-hidden text-center leading-[1.08]"
          >
            <span
              className="block transition-transform duration-500 ease-out"
              style={{ transform: `translateY(-${Number(c) * 10}%)` }}
            >
              {Array.from({ length: 10 }, (_, n) => (
                <span key={n} className="block h-[1.08em]">
                  {n}
                </span>
              ))}
            </span>
          </span>
        )
      })}
    </span>
  )
}
