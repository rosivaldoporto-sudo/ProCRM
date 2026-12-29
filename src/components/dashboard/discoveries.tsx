'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ChevronRight, Clock } from 'lucide-react'

import { formatCurrency } from '@/lib/currency'
import { HOUR_STEP } from '@/lib/dashboard/analise'
import type { Discovery, HeroMetric } from '@/lib/dashboard/types'
import { formatMinutes } from './format'
import { Spark } from './spark'

interface DiscoveriesProps {
  items: Discovery[]
  currency: string
  /** Quando os dados foram lidos, em milissegundos. */
  readAt: number
  onMetric: (m: HeroMetric) => void
  onStage: (id: string) => void
}

/** Cartões que dizem o que merece atenção e levam até lá. */
export function Discoveries({ items, currency, readAt, onMetric, onStage }: DiscoveriesProps) {
  const t = useTranslations('Dashboard.discoveries')
  const goTo = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })

  if (items.length === 0) return null

  const card = (d: Discovery): {
    art: ReactNode
    title: string
    text: string
    action: string
    href?: string
    onClick?: () => void
  } => {
    switch (d.kind) {
      case 'waiting':
        return {
          art: (
            <span className="grid size-11 place-items-center rounded-[15px] bg-warning/15 text-warning-ink">
              <Clock className="size-5" />
            </span>
          ),
          title: t('waiting.title', { count: d.count }),
          text: t('waiting.text', {
            time: formatMinutes((readAt - d.since) / 60_000),
          }),
          action: t('waiting.action'),
          href: '/conversas',
        }
      case 'peak':
        return {
          art: <Spark values={d.spark} active={d.block} color="var(--success)" />,
          title: t('peak.title', {
            from: d.block * HOUR_STEP,
            to: (d.block + 1) * HOUR_STEP,
          }),
          text: t('peak.text', { percent: d.percent }),
          action: t('peak.action'),
          onClick: () => goTo('horarios'),
        }
      case 'trend':
        return {
          art: (
            <Spark
              values={d.spark}
              color={d.metric === 'incoming' ? 'var(--success)' : 'var(--info)'}
            />
          ),
          title: t(`trend.${d.metric}.${d.percent > 0 ? 'up' : 'down'}`, {
            percent: Math.abs(d.percent),
          }),
          text: t('trend.text', { total: d.total, before: d.before }),
          action: t('trend.action'),
          onClick: () => {
            onMetric(d.metric)
            document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' })
          },
        }
      case 'slow':
        return {
          art: <Spark values={d.spark} active={d.dow} color="var(--warning)" />,
          title: t('slow.title', { day: t(`weekday.${d.dow}`) }),
          text: t('slow.text', { time: formatMinutes(d.minutes) }),
          action: t('slow.action'),
          onClick: () => goTo('respostas'),
        }
      case 'stage':
        return {
          art: (
            <Spark
              values={d.spark}
              active={d.spark.indexOf(d.value)}
              color="var(--info)"
            />
          ),
          title: t('stage.title', { percent: d.percent, name: d.name }),
          text: t('stage.text', { value: formatCurrency(d.value, currency) }),
          action: t('stage.action'),
          onClick: () => {
            onStage(d.stageId)
            goTo('funil')
          },
        }
    }
  }

  return (
    <section aria-label={t('title')}>
      <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 sm:gap-4 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none">
        {items.map((d) => {
          const c = card(d)
          const cls =
            'mt-1 -mb-2 inline-flex min-h-11 items-center gap-0.5 self-start text-sm font-semibold text-foreground hover:underline'
          return (
            <article
              key={d.kind === 'trend' ? d.metric : d.kind}
              className="flex w-[min(272px,78vw)] shrink-0 snap-start flex-col rounded-xl bg-card p-[18px] sm:w-auto"
            >
              <div className="mb-3">{c.art}</div>
              <h3 className="text-base leading-snug font-semibold text-foreground">{c.title}</h3>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{c.text}</p>
              {c.href ? (
                <Link href={c.href} className={cls}>
                  {c.action}
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              ) : (
                <button type="button" onClick={c.onClick} className={cls}>
                  {c.action}
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
