'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ChevronLeft, ChevronRight, GitBranch } from 'lucide-react'

import { formatCurrency, formatCurrencyShort } from '@/lib/currency'
import { treemap, type Tile } from '@/lib/dashboard/analise'
import type { FunnelData } from '@/lib/dashboard/types'
import { cn } from '@/lib/utils'
import { EmptyState } from './empty-state'
import { Skeleton } from './skeleton'

/** Dentro de uma etapa, os maiores negócios; o resto vira um bloco só. */
const MAX_DEALS = 14

interface Block {
  id: string
  name: string
  color: string
  value: number
  count: number
  /** Etapa que se abre ao tocar; sem ela o bloco leva ao funil. */
  opens?: string
}

interface FunnelMapProps {
  data: FunnelData | null
  failed: boolean
  currency: string
  stageId: string | null
  onStageChange: (id: string | null) => void
}

export function FunnelMap({ data, failed, currency, stageId, onStageChange }: FunnelMapProps) {
  const t = useTranslations('Dashboard.funnelMap')
  const [byCount, setByCount] = useState(false)
  const [pipelineId, setPipelineId] = useState<string | null>(null)

  const stage = data?.stages.find((s) => s.id === stageId) ?? null

  const blocks = useMemo<Block[]>(() => {
    if (!data) return []
    if (stage) {
      const deals = data.deals
        .filter((d) => d.stageId === stage.id)
        .sort((a, b) => b.value - a.value)
      const list = deals.slice(0, MAX_DEALS).map((d) => ({
        id: d.id,
        name: d.title,
        color: stage.color,
        value: d.value,
        count: 1,
      }))
      const rest = deals.slice(MAX_DEALS)
      if (rest.length) {
        list.push({
          id: 'rest',
          name: t('others', { count: rest.length }),
          color: stage.color,
          value: rest.reduce((a, d) => a + d.value, 0),
          count: rest.length,
        })
      }
      return list
    }
    return data.stages
      .filter((s) => !pipelineId || s.pipelineId === pipelineId)
      .map((s) => {
        const deals = data.deals.filter((d) => d.stageId === s.id)
        return {
          id: s.id,
          name: s.name,
          color: s.color,
          value: deals.reduce((a, d) => a + d.value, 0),
          count: deals.length,
          opens: s.id,
        }
      })
      .filter((b) => b.count > 0)
  }, [data, stage, pipelineId, t])

  const total = blocks.reduce((a, b) => a + b.value, 0)
  const count = blocks.reduce((a, b) => a + b.count, 0)
  // Sem valor nenhum, só a quantidade desenha alguma coisa.
  const counting = byCount || total === 0
  const noValue = counting
    ? 0
    : blocks.reduce((a, b) => a + (b.value > 0 ? 0 : b.count), 0)

  return (
    <section id="funil" className="flex h-full flex-col rounded-xl bg-card p-5">
      <header className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        {stage ? (
          <button
            type="button"
            onClick={() => onStageChange(null)}
            aria-label={t('back', { name: stage.name })}
            className="-ml-1.5 inline-flex min-h-9 min-w-0 items-center gap-1 text-lg font-semibold text-foreground"
          >
            <ChevronLeft className="size-5 shrink-0" aria-hidden />
            <span className="truncate">{stage.name}</span>
          </button>
        ) : (
          <h2 className="text-lg font-semibold text-foreground">{t('title')}</h2>
        )}
        <div role="group" aria-label={t('sizeBy')} className="flex gap-0.5 rounded-xl bg-muted p-1">
          {[false, true].map((c) => (
            <button
              key={String(c)}
              type="button"
              aria-pressed={counting === c}
              disabled={!c && total === 0}
              onClick={() => setByCount(c)}
              className={cn(
                'min-h-7 rounded-lg px-2.5 text-xs font-medium transition-colors disabled:opacity-40',
                counting === c
                  ? 'bg-raised text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(c ? 'byCount' : 'byValue')}
            </button>
          ))}
        </div>
      </header>

      {!data ? (
        failed ? (
          <p className="py-24 text-center text-sm text-muted-foreground">{t('failed')}</p>
        ) : (
          <Skeleton className="mt-4 h-[380px] w-full" />
        )
      ) : (
        <>
          {!stage && data.pipelines.length > 1 && (
            <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
              {[null, ...data.pipelines].map((p) => (
                <button
                  key={p?.id ?? 'all'}
                  type="button"
                  aria-pressed={pipelineId === (p?.id ?? null)}
                  onClick={() => setPipelineId(p?.id ?? null)}
                  className={cn(
                    'min-h-9 shrink-0 rounded-full px-3.5 text-sm font-medium transition-colors',
                    pipelineId === (p?.id ?? null)
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-foreground hover:bg-accent',
                  )}
                >
                  {p?.name ?? t('allPipelines')}
                </button>
              ))}
            </div>
          )}
          {blocks.length === 0 ? (
            <div className="mt-4">
              <EmptyState icon={GitBranch} title={t('empty')} hint={t('emptyHint')} />
            </div>
          ) : (
            <>
              <p className="mt-1 text-xl font-semibold tracking-tight text-foreground">
                {formatCurrency(total, currency)}{' '}
                <span className="text-sm font-normal tracking-normal text-muted-foreground">
                  {t('inDeals', { count })}
                </span>
              </p>
              <Tiles
                blocks={blocks}
                counting={counting}
                total={counting ? count : total}
                currency={currency}
                onOpen={onStageChange}
              />
              <footer className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>
                  {noValue > 0
                    ? t('withoutValue', { count: noValue })
                    : t(stage ? 'hintDeals' : 'hintStages')}
                </span>
                <Link
                  href="/funis"
                  className="inline-flex min-h-9 items-center gap-0.5 text-sm font-medium text-foreground hover:underline"
                >
                  {t('open')}
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              </footer>
            </>
          )}
        </>
      )}
    </section>
  )
}

function Tiles({
  blocks,
  counting,
  total,
  currency,
  onOpen,
}: {
  blocks: Block[]
  counting: boolean
  total: number
  currency: string
  onOpen: (id: string) => void
}) {
  const t = useTranslations('Dashboard.funnelMap')
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<[number, number]>([0, 0])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const tiles = treemap(
    blocks.map((b) => ({ item: b, value: counting ? b.count : b.value })),
    size[0],
    size[1],
  )

  return (
    <div ref={box} className="relative mt-4 h-[min(96vw,380px)] lg:h-auto lg:min-h-[380px] lg:flex-1">
      {tiles.map((tile) => (
        <TileView
          key={tile.item.id}
          tile={tile}
          percent={Math.round(((counting ? tile.item.count : tile.item.value) / total) * 100)}
          main={
            counting
              ? t('deals', { count: tile.item.count })
              : tile.w > 150
                ? formatCurrency(tile.item.value, currency)
                : formatCurrencyShort(tile.item.value, currency)
          }
          full={`${tile.item.name}: ${formatCurrency(tile.item.value, currency)}, ${t('deals', {
            count: tile.item.count,
          })}`}
          onOpen={onOpen}
        />
      ))}
    </div>
  )
}

function TileView({
  tile,
  percent,
  main,
  full,
  onOpen,
}: {
  tile: Tile<Block>
  percent: number
  main: string
  full: string
  onOpen: (id: string) => void
}) {
  const { item, x, y, w, h } = tile
  const large = w > 120 && h > 92
  const labelled = w > 62 && h > 44
  const cls =
    'absolute flex flex-col items-start justify-end overflow-hidden rounded-xl border-[1.5px] border-card bg-clip-padding text-left text-foreground transition-[left,top,width,height,filter] duration-500 ease-out hover:z-10 hover:brightness-95 focus-visible:z-10 dark:hover:brightness-125'
  const style = {
    left: x,
    top: y,
    width: w,
    height: h,
    padding: large ? 12 : 8,
    background: `linear-gradient(${item.color}, ${item.color}) top / 100% ${
      labelled ? 4 : 100
    }${labelled ? 'px' : '%'} no-repeat, color-mix(in oklab, ${item.color} 26%, var(--card))`,
  }
  const body = labelled && (
    <>
      {large && (
        <span className="mb-auto pt-1 text-xs text-foreground/75">{percent}%</span>
      )}
      <span className={cn('w-full truncate', large ? 'text-sm' : 'text-xs')}>{item.name}</span>
      <b
        className={cn(
          'w-full truncate font-semibold tracking-tight',
          large ? 'text-xl' : 'text-sm',
        )}
      >
        {main}
      </b>
    </>
  )
  const opens = item.opens
  return opens ? (
    <button
      type="button"
      title={full}
      aria-label={full}
      className={cls}
      style={style}
      onClick={() => onOpen(opens)}
    >
      {body}
    </button>
  ) : (
    <Link href="/funis" title={full} aria-label={full} className={cls} style={style}>
      {body}
    </Link>
  )
}
