'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { X } from 'lucide-react'

import { change, sumDays } from '@/lib/dashboard/analise'
import type { HeroMetric, PeriodData, PeriodTotals, RangeDays } from '@/lib/dashboard/types'
import { cn } from '@/lib/utils'
import { RollingNumber } from './rolling-number'
import { Skeleton } from './skeleton'
import { createTrama, type CursorPosition, type Trama } from './trama-motor'

const METRICS: { id: HeroMetric; color?: string }[] = [
  { id: 'all' },
  { id: 'incoming', color: 'var(--success)' },
  { id: 'outgoing', color: 'var(--warning)' },
  { id: 'contacts', color: 'var(--info)' },
]
const RANGES: RangeDays[] = [7, 30, 90]

const valueOf = (t: PeriodTotals, m: HeroMetric) =>
  m === 'all' ? t.incoming + t.outgoing : t[m]

function dayLabel(key: string, long = false) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(
    'pt-BR',
    long
      ? { weekday: 'long', day: 'numeric', month: 'long' }
      : { day: 'numeric', month: 'short' },
  )
}

interface HeroProps {
  data: PeriodData | null
  loading: boolean
  failed: boolean
  range: RangeDays
  onRangeChange: (r: RangeDays) => void
  metric: HeroMetric
  onMetricChange: (m: HeroMetric) => void
}

export function Hero({
  data,
  loading,
  failed,
  range,
  onRangeChange,
  metric,
  onMetricChange,
}: HeroProps) {
  const t = useTranslations('Dashboard.hero')
  // O dia fixado pertence aos dados em que foi escolhido: ao trocar o
  // período ele deixa de valer.
  const [pin, setPin] = useState<{ data: PeriodData; index: number } | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const pinned = pin && pin.data === data ? pin.index : null
  const active = hover ?? pinned
  const days = data?.days
  const day = active !== null ? days?.[active] : undefined

  const totals = useMemo(() => (days ? sumDays(days) : null), [days])
  const shown = day ?? totals
  const value = shown ? valueOf(shown, metric) : 0
  const percent =
    !day && totals && data?.previous
      ? change(valueOf(totals, metric), valueOf(data.previous, metric))
      : null
  const count = days?.length ?? range

  return (
    <section className="overflow-hidden rounded-[28px] bg-stage p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title text-foreground">{t('title')}</h1>
        <div
          role="group"
          aria-label={t('period')}
          className="flex gap-0.5 rounded-2xl bg-card p-1"
        >
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => onRangeChange(r)}
              className={cn(
                'min-h-9 rounded-xl px-3 text-sm font-medium transition-colors',
                range === r
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t('days', { count: r })}
            </button>
          ))}
        </div>
      </div>

      {!data ? (
        failed ? (
          <p className="py-24 text-center text-sm text-muted-foreground">{t('failed')}</p>
        ) : (
          <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(280px,.8fr)_1.6fr]">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-[250px] w-full" />
          </div>
        )
      ) : (
        <div
          className={cn(
            'mt-4 grid gap-x-8 transition-opacity lg:grid-cols-[minmax(280px,.8fr)_1.6fr] lg:grid-rows-[1fr_auto]',
            loading && 'opacity-50',
          )}
        >
          <div className="self-center">
            <div className="flex min-h-9 items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground first-letter:uppercase">
                {day
                  ? dayLabel(day.day, true)
                  : t(`label.${metric}`, { count })}
              </p>
              {pinned !== null && (
                <button
                  type="button"
                  onClick={() => setPin(null)}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-sm font-medium text-foreground hover:bg-accent"
                >
                  <X className="size-4" aria-hidden />
                  {t('wholePeriod')}
                </button>
              )}
            </div>
            <RollingNumber
              value={value}
              className="mt-1 text-[clamp(44px,13vw,64px)] font-medium tracking-[-0.045em] text-foreground [font-stretch:112%]"
            />
            <p className="mt-2 min-h-11 max-w-[42ch] text-sm text-muted-foreground">
              {day
                ? t('dayDetail', {
                    incoming: day.incoming,
                    outgoing: day.outgoing,
                    contacts: day.contacts,
                  })
                : percent === null
                  ? t('hint')
                  : percent === 0
                    ? t('same', { count })
                    : t(percent > 0 ? 'more' : 'less', {
                        percent: Math.abs(percent),
                        count,
                      })}
            </p>
          </div>

          <TramaChart
            data={data}
            metric={metric}
            active={active}
            pinned={pinned}
            onHover={setHover}
            onPin={(i) => setPin(i === null ? null : { data, index: i })}
          />

          <div className="mt-4 grid grid-cols-2 gap-1 self-end sm:grid-cols-4 lg:grid-cols-2">
            {METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={metric === m.id}
                onClick={() => onMetricChange(m.id)}
                className={cn(
                  'grid gap-0.5 rounded-[15px] px-3 py-2.5 text-left transition-colors',
                  metric === m.id ? 'bg-card' : 'hover:bg-card/60',
                )}
              >
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {m.color && (
                    <span
                      aria-hidden
                      className="size-2 rounded-[3px]"
                      style={{ background: m.color }}
                    />
                  )}
                  {t(`metric.${m.id}`)}
                </span>
                <b className="text-lg leading-tight font-semibold tracking-tight text-foreground">
                  {(shown ? valueOf(shown, m.id) : 0).toLocaleString('pt-BR')}
                </b>
              </button>
            ))}
          </div>
        </div>
      )}
      {data?.truncated && days && (
        <p className="mt-3 text-xs text-muted-foreground">
          {t('truncated', { day: dayLabel(days[0].day) })}
        </p>
      )}
    </section>
  )
}

function TramaChart({
  data,
  metric,
  active,
  pinned,
  onHover,
  onPin,
}: {
  data: PeriodData
  metric: HeroMetric
  active: number | null
  pinned: number | null
  onHover: (i: number | null) => void
  onPin: (i: number | null) => void
}) {
  const t = useTranslations('Dashboard.hero')
  const canvas = useRef<HTMLCanvasElement>(null)
  const trama = useRef<Trama | null>(null)
  const drag = useRef<{ x: number; moved: boolean } | null>(null)
  const lastX = useRef<number | null>(null)
  const [cursor, setCursor] = useState<CursorPosition | null>(null)
  const [width, setWidth] = useState(0)
  const { days } = data
  const last = days.length - 1

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const engine = createTrama(el)
    trama.current = engine
    const resize = new ResizeObserver(() => {
      setWidth(el.clientWidth)
      engine.refresh()
    })
    resize.observe(el)
    // As cores do canvas vêm do tema; trocar de tema pede novo desenho.
    const theme = new MutationObserver(() => engine.refresh())
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-mode', 'data-theme', 'class'],
    })
    return () => {
      resize.disconnect()
      theme.disconnect()
      engine.destroy()
      trama.current = null
    }
  }, [])

  useEffect(() => {
    trama.current?.show(days, metric)
  }, [days, metric])

  const place = useCallback(() => {
    trama.current?.highlight(active)
    setCursor(active === null ? null : (trama.current?.position(active) ?? null))
  }, [active])
  useEffect(() => {
    // Depois do quadro: a posição sai do desenho já atualizado.
    const id = requestAnimationFrame(place)
    return () => cancelAnimationFrame(id)
  }, [place, days, metric, width])

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left
    if (lastX.current !== null) trama.current?.twist(x - lastX.current)
    lastX.current = x
    if (drag.current && Math.abs(x - drag.current.x) > 4) drag.current.moved = true
    const i = trama.current?.indexAt(x) ?? null
    if (i !== active) onHover(i)
    return i
  }
  const leave = () => {
    lastX.current = null
    drag.current = null
    onHover(null)
  }

  const stride = Math.max(1, Math.ceil(days.length / (width < 480 ? 4 : 7)))
  const both = metric === 'all'
  const color = METRICS.find((m) => m.id === metric)?.color ?? 'var(--success)'
  const now = active ?? last
  const x = (i: number) => (width ? 22 + (i * (width - 44)) / Math.max(1, last) : 0)

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={t('slider')}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={now}
      aria-valuetext={`${dayLabel(days[now].day, true)}: ${t('dayDetail', {
        incoming: days[now].incoming,
        outgoing: days[now].outgoing,
        contacts: days[now].contacts,
      })}`}
      className="relative -mx-4 cursor-ew-resize touch-pan-y rounded-2xl select-none focus-visible:outline-offset-[-3px] sm:-mx-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:ml-0"
      onPointerDown={(e) => {
        if (e.button) return
        const left = e.currentTarget.getBoundingClientRect().left
        drag.current = { x: e.clientX - left, moved: false }
        lastX.current = null
        e.currentTarget.setPointerCapture(e.pointerId)
        move(e)
      }}
      onPointerMove={(e) => {
        if (drag.current || e.pointerType === 'mouse') move(e)
      }}
      onPointerUp={(e) => {
        if (!drag.current) return
        const { moved } = drag.current
        const i = move(e)
        drag.current = null
        // Tocar de novo no dia fixado solta.
        onPin(!moved && i === pinned ? null : i)
        if (e.pointerType !== 'mouse' || i === pinned) leave()
      }}
      onPointerCancel={leave}
      onPointerLeave={() => {
        if (!drag.current) leave()
      }}
      onKeyDown={(e) => {
        const next = {
          ArrowLeft: now - 1,
          ArrowRight: pinned === null ? last : now + 1,
          Home: 0,
          End: last,
        }[e.key]
        if (e.key === 'Escape') return onPin(null)
        if (next === undefined) return
        e.preventDefault()
        trama.current?.twist(next < now ? -30 : 30)
        onPin(Math.max(0, Math.min(last, next)))
      }}
    >
      <canvas ref={canvas} aria-hidden className="block h-[200px] w-full lg:h-[250px]" />
      {cursor && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 h-[200px] transition-transform duration-150 ease-out lg:h-[250px]"
          style={{ transform: `translateX(${cursor.x}px)` }}
        >
          <span className="absolute inset-y-0 -left-px w-px bg-foreground/35" />
          <CursorDot y={cursor.upper} color={color} />
          {both && <CursorDot y={cursor.lower} color="var(--warning)" />}
        </div>
      )}
      <div aria-hidden className="relative h-7 text-xs text-muted-foreground">
        {days.map((d, i) => {
          const near = active !== null && Math.abs(i - active) < stride && i !== active
          // De trás para frente, para hoje sempre aparecer.
          if (i !== active && ((last - i) % stride !== 0 || near)) return null
          return (
            <span
              key={d.day}
              className={cn(
                'absolute top-1.5 whitespace-nowrap',
                i === active && 'font-semibold text-foreground',
                x(i) < 34 ? '' : x(i) > width - 34 ? '-translate-x-full' : '-translate-x-1/2',
              )}
              style={{ left: x(i) < 34 ? 12 : x(i) > width - 34 ? width - 12 : x(i) }}
            >
              {dayLabel(d.day)}
            </span>
          )
        })}
      </div>
    </div>
  )
}

function CursorDot({ y, color }: { y: number; color: string }) {
  return (
    <span
      className="absolute -top-1.5 -left-1.5 size-3 rounded-full border-[3px] bg-stage transition-transform duration-150 ease-out"
      style={{ borderColor: color, transform: `translateY(${y}px)` }}
    />
  )
}
