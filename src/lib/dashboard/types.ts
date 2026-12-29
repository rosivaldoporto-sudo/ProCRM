// Shared result shapes the dashboard components consume. Centralised
// here so each component stays thin and the page-level loader wires
// them up without type gymnastics.

export interface MetricDelta {
  current: number
  previous: number
}

export interface MetricsBundle {
  activeConversations: MetricDelta
  newContactsToday: MetricDelta
  messagesSentToday: MetricDelta
}

export type RangeDays = 7 | 30 | 90

export interface MessageEvent {
  conversationId: string
  fromCustomer: boolean
  /** Milissegundos. */
  at: number
}

export interface PeriodTotals {
  incoming: number
  outgoing: number
  contacts: number
}

export interface DayPoint extends PeriodTotals {
  day: string // YYYY-MM-DD local
}

/** O que a trama destaca: tudo ou uma das três medidas. */
export type HeroMetric = 'all' | keyof PeriodTotals

export interface PeriodData {
  days: DayPoint[]
  messages: MessageEvent[]
  /** Mesmo intervalo, logo antes. Null quando não dá para comparar. */
  previous: PeriodTotals | null
  /** O volume passou do limite e o período começa depois do pedido. */
  truncated: boolean
}

export interface ReplySample {
  at: number
  minutes: number
}

export interface ReplyDay {
  /** 0 = segunda … 6 = domingo. */
  dow: number
  samples: number
  median: number | null
  /** Fração (0 a 1) respondida dentro da meta. */
  onTarget: number
}

export interface ReplySummary extends Omit<ReplyDay, 'dow'> {
  days: ReplyDay[]
}

export interface HeatCell {
  dow: number
  block: number
  count: number
}

export interface FunnelStage {
  id: string
  pipelineId: string
  name: string
  color: string
}

export interface FunnelDeal {
  id: string
  stageId: string
  title: string
  value: number
}

export interface FunnelData {
  pipelines: { id: string; name: string }[]
  stages: FunnelStage[]
  deals: FunnelDeal[]
}

export type Discovery =
  | { kind: 'waiting'; count: number; since: number }
  | { kind: 'peak'; block: number; percent: number; spark: number[] }
  | {
      kind: 'trend'
      metric: 'incoming' | 'contacts'
      percent: number
      total: number
      before: number
      spark: number[]
    }
  | { kind: 'slow'; dow: number; minutes: number; spark: number[] }
  | {
      kind: 'stage'
      stageId: string
      name: string
      value: number
      percent: number
      spark: number[]
    }

export type ActivityKind =
  | 'message'
  | 'deal'
  | 'broadcast'
  | 'automation'
  | 'contact'

export interface ActivityItem {
  id: string
  kind: ActivityKind
  /** Primary line of text rendered in the feed. Pre-formatted. */
  text: string
  /** ISO timestamp the item happened at, drives relative-time + sort. */
  at: string
  /** Optional deep-link for the whole row (not all items have a target). */
  href?: string
}
