'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { HOUR_BLOCKS, HOUR_STEP } from '@/lib/dashboard/analise'
import type { HeatCell } from '@/lib/dashboard/types'

/** Quando os clientes escrevem: dias da semana por faixa de horas. */
export function HoursMap({ cells }: { cells: HeatCell[] }) {
  const t = useTranslations('Dashboard.hoursMap')
  const [selected, setSelected] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)

  const counts = cells.map((c) => c.count)
  const top = Math.max(...counts)
  const total = counts.reduce((a, b) => a + b, 0)
  const best = counts.indexOf(top)
  const shown = cells[hover ?? selected ?? best]
  const focusable = selected ?? best
  const slot = (c: HeatCell) =>
    t('slot', {
      day: t(`weekdayLong.${c.dow}`),
      from: c.block * HOUR_STEP,
      to: (c.block + 1) * HOUR_STEP,
    })

  return (
    <section id="horarios" className="rounded-xl bg-card p-5">
      <h2 className="text-lg font-semibold text-foreground">{t('title')}</h2>
      {total === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <>
          <p className="mt-1 min-h-10 text-sm text-muted-foreground">
            <b className="font-semibold text-foreground">
              {t('messages', { count: shown.count })}
            </b>{' '}
            {slot(shown)}
            {hover === null && selected === null && ` ${t('best')}`}
          </p>
          <div
            role="grid"
            aria-label={t('title')}
            className="mt-2 grid gap-[3px]"
            style={{ gridTemplateColumns: `30px repeat(${HOUR_BLOCKS}, minmax(0, 1fr))` }}
            onPointerLeave={() => setHover(null)}
            onKeyDown={(e) => {
              const step = {
                ArrowLeft: -1,
                ArrowRight: 1,
                ArrowUp: -HOUR_BLOCKS,
                ArrowDown: HOUR_BLOCKS,
              }[e.key]
              const next = focusable + (step ?? 0)
              if (!step || next < 0 || next >= cells.length) return
              e.preventDefault()
              setHover(null)
              setSelected(next)
              e.currentTarget.querySelector<HTMLElement>(`[data-cell="${next}"]`)?.focus()
            }}
          >
            {Array.from({ length: 7 }, (_, dow) => (
              <div key={dow} role="row" className="contents">
                <span role="rowheader" className="self-center text-xs text-muted-foreground">
                  {t(`weekday.${dow}`)}
                </span>
                {cells.slice(dow * HOUR_BLOCKS, (dow + 1) * HOUR_BLOCKS).map((c) => {
                  const i = dow * HOUR_BLOCKS + c.block
                  return (
                    <div key={c.block} role="gridcell" className="flex">
                      <button
                        type="button"
                        data-cell={i}
                        tabIndex={i === focusable ? 0 : -1}
                        aria-pressed={selected === i}
                        aria-label={`${slot(c)}: ${t('messages', { count: c.count })}`}
                        onPointerEnter={(e) => {
                          if (e.pointerType === 'mouse') setHover(i)
                        }}
                        onClick={() => {
                          setHover(null)
                          setSelected(selected === i ? null : i)
                        }}
                        className="h-7 w-full rounded-md transition-[box-shadow,background] hover:shadow-[0_0_0_2px_var(--foreground)] aria-pressed:shadow-[0_0_0_2px_var(--foreground)]"
                        style={{
                          background: c.count
                            ? `color-mix(in oklab, var(--success) ${Math.round(
                                14 + (c.count / top) * 86,
                              )}%, var(--muted))`
                            : 'var(--muted)',
                        }}
                      />
                    </div>
                  )
                })}
              </div>
            ))}
            <span />
            {Array.from({ length: HOUR_BLOCKS }, (_, b) => (
              <span key={b} aria-hidden className="text-xs text-muted-foreground">
                {b % 3 === 0 ? `${b * HOUR_STEP}h` : ''}
              </span>
            ))}
          </div>
          <div aria-hidden className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            {t('fewer')}
            <span
              className="h-2 w-24 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, color-mix(in oklab, var(--success) 14%, var(--muted)), var(--success))',
              }}
            />
            {t('more')}
          </div>
        </>
      )}
    </section>
  )
}
