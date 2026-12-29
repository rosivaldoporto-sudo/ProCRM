'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { DollarSign, MessageSquare, Send, UserPlus } from 'lucide-react'

import { ActivityFeed } from '@/components/dashboard/activity-feed'
import { Discoveries } from '@/components/dashboard/discoveries'
import { FunnelMap } from '@/components/dashboard/funnel-map'
import { Hero } from '@/components/dashboard/hero'
import { HoursMap } from '@/components/dashboard/hours-map'
import { MetricCard } from '@/components/dashboard/metric-card'
import { QuickActions } from '@/components/dashboard/quick-actions'
import { ReplyDial } from '@/components/dashboard/reply-dial'
import { Skeleton, SkeletonCard } from '@/components/dashboard/skeleton'
import { useAuth } from '@/hooks/use-auth'
import { formatCurrency } from '@/lib/currency'
import {
  discoveries,
  heatCells,
  replySamples,
  summarizeReplies,
} from '@/lib/dashboard/analise'
import {
  loadActivity,
  loadFunnel,
  loadMetrics,
  loadPeriod,
} from '@/lib/dashboard/queries'
import type {
  ActivityItem,
  FunnelData,
  HeroMetric,
  MetricsBundle,
  PeriodData,
  RangeDays,
} from '@/lib/dashboard/types'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

type Loaded = PeriodData & { readAt: number }

export default function DashboardPage() {
  const t = useTranslations('Dashboard.page')
  const { defaultCurrency } = useAuth()

  const [metrics, setMetrics] = useState<MetricsBundle | null>(null)
  const [metricsLoading, setMetricsLoading] = useState(true)
  const [activity, setActivity] = useState<ActivityItem[] | null>(null)
  const [activityLoading, setActivityLoading] = useState(true)
  const [funnel, setFunnel] = useState<FunnelData | null>(null)
  const [funnelFailed, setFunnelFailed] = useState(false)

  const [range, setRange] = useState<RangeDays>(30)
  // Cada período fica guardado: voltar a ele não consulta de novo.
  const [periods, setPeriods] = useState<Partial<Record<RangeDays, Loaded>>>({})
  const [failed, setFailed] = useState<Partial<Record<RangeDays, boolean>>>({})
  // O último período carregado continua na tela enquanto o novo chega.
  const [lastRange, setLastRange] = useState<RangeDays>(30)

  const [metric, setMetric] = useState<HeroMetric>('all')
  const [stageId, setStageId] = useState<string | null>(null)

  const loadRange = useCallback((r: RangeDays) => {
    loadPeriod(createClient(), r)
      .then((p) => {
        setPeriods((prev) => ({ ...prev, [r]: { ...p, readAt: Date.now() } }))
        setLastRange(r)
      })
      .catch((err) => {
        console.error('[dashboard] period failed:', err)
        setFailed((prev) => ({ ...prev, [r]: true }))
      })
  }, [])

  useEffect(() => {
    const db = createClient()
    // Tudo em paralelo: uma consulta lenta não segura as outras partes.
    loadRange(30)
    loadMetrics(db)
      .then(setMetrics)
      .catch((err) => console.error('[dashboard] metrics failed:', err))
      .finally(() => setMetricsLoading(false))
    loadFunnel(db)
      .then(setFunnel)
      .catch((err) => {
        console.error('[dashboard] funnel failed:', err)
        setFunnelFailed(true)
      })
    loadActivity(db, 50)
      .then(setActivity)
      .catch((err) => console.error('[dashboard] activity failed:', err))
      .finally(() => setActivityLoading(false))
  }, [loadRange])

  const changeRange = (r: RangeDays) => {
    setRange(r)
    if (periods[r]) {
      setLastRange(r)
      return
    }
    setFailed((prev) => ({ ...prev, [r]: false }))
    loadRange(r)
  }

  const rangeFailed = failed[range] ?? false
  const period = periods[range] ?? (rangeFailed ? null : periods[lastRange]) ?? null
  const loading = !periods[range] && !rangeFailed

  const analysis = useMemo(() => {
    if (!period) return null
    const replies = summarizeReplies(replySamples(period.messages))
    return {
      replies,
      heat: heatCells(period.messages),
      cards: discoveries({ ...period, replies, funnel }),
    }
  }, [period, funnel])

  const week = periods[30]?.days.slice(-7)
  const openValue = funnel?.deals.reduce((a, d) => a + d.value, 0) ?? 0
  const stale = cn('transition-opacity', loading && 'opacity-50')

  return (
    <div className="space-y-6">
      <Hero
        data={period}
        loading={loading}
        failed={rangeFailed}
        range={range}
        onRangeChange={changeRange}
        metric={metric}
        onMetricChange={setMetric}
      />

      {analysis ? (
        <div className={stale}>
          <Discoveries
            items={analysis.cards}
            currency={defaultCurrency}
            readAt={period!.readAt}
            onMetric={setMetric}
            onStage={setStageId}
          />
        </div>
      ) : (
        !rangeFailed && <Skeleton className="h-48 w-full rounded-xl" />
      )}

      <section aria-label={t('now')} className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {metricsLoading || !metrics ? (
          Array.from({ length: 4 }, (_, i) => <SkeletonCard key={i} />)
        ) : (
          <>
            <MetricCard
              title={t('activeConversations')}
              value={metrics.activeConversations.current.toLocaleString('pt-BR')}
              icon={MessageSquare}
              href="/conversas"
              color="var(--success-ink)"
              spark={week?.map((d) => d.incoming)}
              delta={{
                sign: metrics.activeConversations.previous,
                label: deltaLabel(
                  metrics.activeConversations.previous,
                  t('newTodayVsYesterday'),
                  t('noChange', { suffix: t('vsYesterday') }),
                ),
              }}
            />
            <MetricCard
              title={t('newContactsToday')}
              value={metrics.newContactsToday.current.toLocaleString('pt-BR')}
              icon={UserPlus}
              href="/contatos"
              color="var(--info-ink)"
              spark={week?.map((d) => d.contacts)}
              delta={deltaOf(metrics.newContactsToday)}
            />
            <MetricCard
              title={t('messagesSentToday')}
              value={metrics.messagesSentToday.current.toLocaleString('pt-BR')}
              icon={Send}
              href="/conversas"
              color="var(--warning-ink)"
              spark={week?.map((d) => d.outgoing)}
              delta={deltaOf(metrics.messagesSentToday)}
            />
            <MetricCard
              title={t('openDealsValue')}
              value={funnel ? formatCurrency(openValue, defaultCurrency) : '—'}
              icon={DollarSign}
              href="/funis"
              color="var(--foreground)"
              subtitle={funnel ? t('openDeals', { count: funnel.deals.length }) : undefined}
            />
          </>
        )}
      </section>

      <QuickActions />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <FunnelMap
          data={funnel}
          failed={funnelFailed}
          currency={defaultCurrency}
          stageId={stageId}
          onStageChange={setStageId}
        />
        <div className={cn('grid content-start gap-4', stale)}>
          {analysis ? (
            <>
              <ReplyDial data={analysis.replies} />
              <HoursMap cells={analysis.heat} />
            </>
          ) : (
            !rangeFailed && <Skeleton className="h-[380px] w-full rounded-xl" />
          )}
        </div>
      </div>

      <ActivityFeed items={activity} loading={activityLoading} />
    </div>
  )

  function deltaOf({ current, previous }: { current: number; previous: number }) {
    return {
      sign: current - previous,
      label: deltaLabel(
        current - previous,
        t('vsYesterday'),
        t('noChange', { suffix: t('vsYesterday') }),
      ),
    }
  }
}

function deltaLabel(delta: number, suffix: string, noChangeLabel: string): string {
  if (delta === 0) return noChangeLabel
  const sign = delta > 0 ? '+' : ''
  return `${sign}${delta.toLocaleString('pt-BR')} ${suffix}`
}
