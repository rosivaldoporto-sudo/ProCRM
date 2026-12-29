'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Clock } from 'lucide-react'

import { REPLY_TARGET_MIN } from '@/lib/dashboard/analise'
import type { ReplySummary } from '@/lib/dashboard/types'
import { cn } from '@/lib/utils'
import { EmptyState } from './empty-state'
import { formatMinutes } from './format'

const TICKS = 72

/** Quanto das respostas sai na meta, com um dia da semana por barra. */
export function ReplyDial({ data }: { data: ReplySummary }) {
  const t = useTranslations('Dashboard.replyDial')
  const [selected, setSelected] = useState<number | null>(null)
  // Um dia sem respostas no período não tem o que mostrar.
  const day = data.days.find((d) => d.dow === selected && d.samples > 0) ?? null
  const now = day ?? data
  const lit = Math.round(now.onTarget * TICKS)
  const top = Math.max(...data.days.map((d) => d.median ?? 0), REPLY_TARGET_MIN)

  return (
    <section id="respostas" className="rounded-xl bg-card p-5">
      <h2 className="text-lg font-semibold text-foreground">{t('title')}</h2>
      {data.samples === 0 ? (
        <div className="mt-4">
          <EmptyState icon={Clock} title={t('empty')} hint={t('emptyHint')} />
        </div>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-5">
            <div className="relative size-32 shrink-0">
              <svg viewBox="0 0 200 200" aria-hidden className="size-full">
                {Array.from({ length: TICKS }, (_, i) => (
                  <path
                    key={i}
                    d={`M100 ${i % 18 ? 9 : 4}V24`}
                    transform={`rotate(${(i * 360) / TICKS} 100 100)`}
                    strokeWidth={i < lit ? 4.2 : 2.6}
                    strokeLinecap="round"
                    className="transition-[stroke] duration-300"
                    style={{
                      stroke:
                        i < lit
                          ? 'var(--success)'
                          : 'color-mix(in oklab, var(--foreground) 18%, transparent)',
                      transitionDelay: `${i * 6}ms`,
                    }}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 grid place-content-center text-center leading-tight">
                <b className="text-[27px] font-medium tracking-tight text-foreground">
                  {Math.round(now.onTarget * 100)}%
                </b>
                <small className="text-xs text-muted-foreground">
                  {t('within', { minutes: REPLY_TARGET_MIN })}
                </small>
              </div>
            </div>
            <div className="min-w-0" aria-live="polite">
              <p className="text-sm text-muted-foreground first-letter:uppercase">
                {day ? t(`weekdayLong.${day.dow}`) : t('everyDay')}
              </p>
              <p className="text-xl font-semibold tracking-tight text-foreground">
                {formatMinutes(now.median ?? 0)}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('explain', { count: now.samples })}
              </p>
            </div>
          </div>

          <div role="group" aria-label={t('byWeekday')} className="relative mt-5 flex h-[120px]">
            <span
              aria-hidden
              className="pointer-events-none absolute inset-x-0 z-10 border-t-[1.5px] border-dashed border-foreground/40"
              style={{ bottom: 24 + (REPLY_TARGET_MIN / top) * 78 }}
            />
            {data.days.map((d) => {
              const on = day === d
              const label = d.samples
                ? t('bar', {
                    day: t(`weekdayLong.${d.dow}`),
                    time: formatMinutes(d.median ?? 0),
                  })
                : t('barEmpty', { day: t(`weekdayLong.${d.dow}`) })
              return (
                <button
                  key={d.dow}
                  type="button"
                  aria-pressed={on}
                  aria-label={label}
                  title={label}
                  disabled={!d.samples}
                  onClick={() => setSelected(on ? null : d.dow)}
                  className="group flex flex-1 flex-col items-center justify-end"
                >
                  <span
                    className="w-3/5 max-w-7 rounded-t-[5px] transition-[background,height] duration-300 group-hover:brightness-95"
                    style={{
                      height: d.samples ? Math.max(3, ((d.median ?? 0) / top) * 78) : 0,
                      background:
                        on || !day
                          ? 'var(--warning)'
                          : 'color-mix(in oklab, var(--warning) 34%, var(--muted))',
                    }}
                  />
                  <span
                    className={cn(
                      'h-6 pt-1.5 text-xs',
                      on ? 'font-semibold text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {t(`weekday.${d.dow}`)}
                  </span>
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {t('legend', { minutes: REPLY_TARGET_MIN })}
          </p>
        </>
      )}
    </section>
  )
}
