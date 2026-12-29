import type { ComponentType } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Spark } from './spark'

interface MetricCardProps {
  title: string
  /** Já formatado para exibição. */
  value: string
  icon: ComponentType<{ className?: string }>
  href: string
  /** Cor da medida: a mesma nos outros gráficos do painel. */
  color: string
  /** Últimos dias, para dar contexto ao número. */
  spark?: number[]
  delta?: {
    /** Positivo, negativo ou zero define a seta e a cor. */
    sign: number
    label: string
  }
  subtitle?: string
}

export function MetricCard({
  title,
  value,
  icon: Icon,
  href,
  color,
  spark,
  delta,
  subtitle,
}: MetricCardProps) {
  return (
    <Link
      href={href}
      className="flex flex-col rounded-xl bg-card p-4 transition-colors hover:bg-accent sm:p-5"
    >
      <span className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">{title}</span>
        <span
          className="grid size-9 shrink-0 place-items-center rounded-xl"
          style={{ background: `color-mix(in oklab, ${color} 15%, transparent)`, color }}
        >
          <Icon className="size-4" />
        </span>
      </span>
      <span className="figure mt-2 text-[clamp(1.375rem,6vw,2rem)] text-foreground">{value}</span>
      {delta ? (
        <DeltaRow sign={delta.sign} label={delta.label} />
      ) : (
        subtitle && <span className="mt-2 text-sm text-muted-foreground">{subtitle}</span>
      )}
      {spark && spark.length > 1 && (
        <span className="mt-auto block pt-3 [&_svg]:h-8">
          <Spark values={spark} color={color} />
        </span>
      )}
    </Link>
  )
}

function DeltaRow({ sign, label }: { sign: number; label: string }) {
  const Arrow = sign > 0 ? ArrowUp : sign < 0 ? ArrowDown : Minus
  return (
    <span
      className={cn(
        'mt-2 flex items-start gap-1 text-sm',
        sign > 0
          ? 'text-success-ink'
          : sign < 0
            ? 'text-destructive'
            : 'text-muted-foreground',
      )}
    >
      <Arrow className="mt-0.5 size-4 shrink-0" aria-hidden />
      {label}
    </span>
  )
}
