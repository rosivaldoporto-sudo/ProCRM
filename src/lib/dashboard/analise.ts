// Contas do painel, sem banco nem React: tudo aqui recebe os dados já
// carregados e devolve o que cada gráfico desenha.
import { localDayKey, mondayIndex } from './date-utils'
import type {
  DayPoint,
  Discovery,
  FunnelData,
  HeatCell,
  MessageEvent,
  PeriodTotals,
  ReplyDay,
  ReplySample,
  ReplySummary,
} from './types'

export const REPLY_TARGET_MIN = 5
/** O mapa de horários junta de 2 em 2 horas para caber no celular. */
export const HOUR_STEP = 2
export const HOUR_BLOCKS = 24 / HOUR_STEP

export function buildDays(
  keys: string[],
  messages: MessageEvent[],
  contacts: number[],
): DayPoint[] {
  const days = new Map<string, DayPoint>(
    keys.map((day) => [day, { day, incoming: 0, outgoing: 0, contacts: 0 }]),
  )
  for (const m of messages) {
    const d = days.get(localDayKey(new Date(m.at)))
    if (!d) continue
    if (m.fromCustomer) d.incoming += 1
    else d.outgoing += 1 // equipe e robô contam como enviadas
  }
  for (const at of contacts) {
    const d = days.get(localDayKey(new Date(at)))
    if (d) d.contacts += 1
  }
  return keys.map((k) => days.get(k)!)
}

export function sumDays(days: DayPoint[]): PeriodTotals {
  return days.reduce(
    (t, d) => ({
      incoming: t.incoming + d.incoming,
      outgoing: t.outgoing + d.outgoing,
      contacts: t.contacts + d.contacts,
    }),
    { incoming: 0, outgoing: 0, contacts: 0 },
  )
}

function byConversation(messages: MessageEvent[]) {
  const map = new Map<string, MessageEvent[]>()
  for (const m of messages) {
    const list = map.get(m.conversationId)
    if (list) list.push(m)
    else map.set(m.conversationId, [m])
  }
  for (const list of map.values()) list.sort((a, b) => a.at - b.at)
  return map
}

/**
 * Tempo entre a primeira mensagem do cliente sem resposta e o próximo
 * envio. Várias mensagens seguidas do cliente contam uma vez só.
 */
export function replySamples(messages: MessageEvent[]): ReplySample[] {
  const out: ReplySample[] = []
  for (const list of byConversation(messages).values()) {
    let pending: number | null = null
    for (const m of list) {
      if (m.fromCustomer) pending ??= m.at
      else if (pending !== null) {
        out.push({ at: pending, minutes: (m.at - pending) / 60_000 })
        pending = null
      }
    }
  }
  return out
}

/** Conversas cuja última mensagem do período é do cliente. */
export function waitingConversations(messages: MessageEvent[]) {
  let count = 0
  let oldest: number | null = null
  for (const list of byConversation(messages).values()) {
    if (!list[list.length - 1].fromCustomer) continue
    count += 1
    // A espera começa na primeira mensagem depois do último envio.
    let i = list.length - 1
    while (i > 0 && list[i - 1].fromCustomer) i -= 1
    if (oldest === null || list[i].at < oldest) oldest = list[i].at
  }
  return { count, oldest }
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

function summarize(minutes: number[]): Omit<ReplyDay, 'dow'> {
  return {
    samples: minutes.length,
    median: median(minutes),
    onTarget: minutes.length
      ? minutes.filter((m) => m <= REPLY_TARGET_MIN).length / minutes.length
      : 0,
  }
}

export function summarizeReplies(samples: ReplySample[]): ReplySummary {
  const byDow: number[][] = Array.from({ length: 7 }, () => [])
  for (const s of samples) byDow[mondayIndex(new Date(s.at))].push(s.minutes)
  return {
    ...summarize(samples.map((s) => s.minutes)),
    days: byDow.map((m, dow) => ({ dow, ...summarize(m) })),
  }
}

/** Mensagens recebidas por dia da semana (segunda = 0) e faixa de horas. */
export function heatCells(messages: MessageEvent[]): HeatCell[] {
  const cells: HeatCell[] = Array.from({ length: 7 * HOUR_BLOCKS }, (_, i) => ({
    dow: Math.floor(i / HOUR_BLOCKS),
    block: i % HOUR_BLOCKS,
    count: 0,
  }))
  for (const m of messages) {
    if (!m.fromCustomer) continue
    const d = new Date(m.at)
    const block = Math.floor(d.getHours() / HOUR_STEP)
    cells[mondayIndex(d) * HOUR_BLOCKS + block].count += 1
  }
  return cells
}

/** Variação em % contra o período anterior; null sem base de comparação. */
export function change(now: number, before: number | undefined): number | null {
  if (!before) return null
  return Math.round(((now - before) / before) * 100)
}

/** Os avisos em destaque, do mais urgente para o menos. */
export function discoveries(input: {
  days: DayPoint[]
  messages: MessageEvent[]
  previous: PeriodTotals | null
  replies: ReplySummary
  funnel: FunnelData | null
}): Discovery[] {
  const { days, messages, previous, replies, funnel } = input
  const out: { weight: number; card: Discovery }[] = []
  const totals = sumDays(days)

  const waiting = waitingConversations(messages)
  if (waiting.count > 0 && waiting.oldest !== null) {
    out.push({
      weight: 100,
      card: {
        kind: 'waiting',
        count: waiting.count,
        since: waiting.oldest,
      },
    })
  }

  if (totals.incoming >= 10) {
    const hours = Array<number>(HOUR_BLOCKS).fill(0)
    for (const c of heatCells(messages)) hours[c.block] += c.count
    const block = hours.indexOf(Math.max(...hours))
    out.push({
      weight: 40,
      card: {
        kind: 'peak',
        block,
        percent: Math.round((hours[block] / totals.incoming) * 100),
        spark: hours,
      },
    })
  }

  for (const metric of ['incoming', 'contacts'] as const) {
    const percent = change(totals[metric], previous?.[metric])
    if (percent === null || Math.abs(percent) < 15 || totals[metric] < 5) continue
    out.push({
      weight: metric === 'incoming' ? 60 : 55,
      card: {
        kind: 'trend',
        metric,
        percent,
        total: totals[metric],
        before: previous![metric],
        spark: days.slice(-14).map((d) => d[metric]),
      },
    })
  }

  const slow = replies.days
    .filter((d) => d.samples >= 3 && (d.median ?? 0) > REPLY_TARGET_MIN)
    .sort((a, b) => b.median! - a.median!)[0]
  if (slow) {
    out.push({
      weight: 50,
      card: {
        kind: 'slow',
        dow: slow.dow,
        minutes: slow.median!,
        spark: replies.days.map((d) => d.median ?? 0),
      },
    })
  }

  if (funnel) {
    const total = funnel.deals.reduce((a, d) => a + d.value, 0)
    const sums = funnel.stages.map((s) =>
      funnel.deals.reduce((a, d) => (d.stageId === s.id ? a + d.value : a), 0),
    )
    const top = sums.indexOf(Math.max(...sums))
    const active = sums.filter((v) => v > 0)
    if (total > 0 && active.length > 1) {
      out.push({
        weight: 45,
        card: {
          kind: 'stage',
          stageId: funnel.stages[top].id,
          name: funnel.stages[top].name,
          value: sums[top],
          percent: Math.round((sums[top] / total) * 100),
          spark: active,
        },
      })
    }
  }

  return out
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4)
    .map((o) => o.card)
}

export interface Tile<T> {
  item: T
  x: number
  y: number
  w: number
  h: number
}

/** Mapa em blocos: a área de cada um é proporcional ao valor. */
export function treemap<T>(
  items: { item: T; value: number }[],
  width: number,
  height: number,
): Tile<T>[] {
  const list = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value)
  const total = list.reduce((a, i) => a + i.value, 0)
  if (!total || width <= 0 || height <= 0) return []
  const rest = list.map((i) => ({
    item: i.item,
    area: (i.value / total) * width * height,
  }))
  const out: Tile<T>[] = []
  let x = 0
  let y = 0
  let w = width
  let h = height
  const worst = (row: { area: number }[], side: number) => {
    const s = row.reduce((a, b) => a + b.area, 0)
    return Math.max(
      ...row.map((b) =>
        Math.max((side * side * b.area) / (s * s), (s * s) / (side * side * b.area)),
      ),
    )
  }
  while (rest.length) {
    const side = Math.min(w, h)
    const row = [rest.shift()!]
    while (rest.length && worst([...row, rest[0]], side) <= worst(row, side)) {
      row.push(rest.shift()!)
    }
    const thick = row.reduce((a, b) => a + b.area, 0) / side
    const across = w >= h
    let p = 0
    for (const b of row) {
      const len = b.area / thick
      out.push(
        across
          ? { item: b.item, x, y: y + p, w: thick, h: len }
          : { item: b.item, x: x + p, y, w: len, h: thick },
      )
      p += len
    }
    if (across) {
      x += thick
      w -= thick
    } else {
      y += thick
      h -= thick
    }
  }
  return out
}
