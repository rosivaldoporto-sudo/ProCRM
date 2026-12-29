import { describe, expect, it } from 'vitest'

import {
  buildDays,
  change,
  discoveries,
  heatCells,
  HOUR_BLOCKS,
  median,
  replySamples,
  summarizeReplies,
  treemap,
  waitingConversations,
} from './analise'
import type { MessageEvent } from './types'

const msg = (time: string, fromCustomer: boolean, conversationId = 'a'): MessageEvent => ({
  conversationId,
  fromCustomer,
  at: new Date(time).getTime(),
})

describe('buildDays', () => {
  it('mantém dias vazios e ignora o que está fora do período', () => {
    const days = buildDays(
      ['2026-12-28', '2026-12-29'],
      [
        msg('2026-12-29T10:00:00', true),
        msg('2026-12-29T10:01:00', false),
        msg('2026-12-20T10:00:00', true),
      ],
      [new Date('2026-12-29T23:59:00').getTime()],
    )
    expect(days).toEqual([
      { day: '2026-12-28', incoming: 0, outgoing: 0, contacts: 0 },
      { day: '2026-12-29', incoming: 1, outgoing: 1, contacts: 1 },
    ])
  })
})

describe('respostas', () => {
  it('conta uma vez a sequência de mensagens do cliente, em qualquer ordem', () => {
    const samples = replySamples([
      msg('2026-12-28T10:10:00', false),
      msg('2026-12-28T10:04:00', true),
      msg('2026-12-28T10:00:00', true),
      msg('2026-12-28T10:20:00', false),
      msg('2026-12-28T10:02:00', false, 'b'),
    ])
    expect(samples.map((s) => s.minutes)).toEqual([10])
  })

  it('resume a meta e a mediana por dia da semana', () => {
    // 28/12/2026 é uma segunda-feira.
    const at = new Date('2026-12-28T10:00:00').getTime()
    const r = summarizeReplies([
      { at, minutes: 5 },
      { at, minutes: 60 },
    ])
    expect(r.onTarget).toBe(0.5)
    expect(r.days[0]).toEqual({ dow: 0, samples: 2, median: 32.5, onTarget: 0.5 })
    expect(r.days[1].median).toBeNull()
  })

  it('acha quem espera desde a primeira mensagem sem resposta', () => {
    const first = msg('2026-12-28T11:00:00', true)
    expect(
      waitingConversations([
        msg('2026-12-28T10:00:00', false),
        msg('2026-12-28T12:00:00', true),
        first,
        msg('2026-12-28T09:00:00', true, 'b'),
        msg('2026-12-28T09:05:00', false, 'b'),
      ]),
    ).toEqual({ count: 1, oldest: first.at })
  })
})

it('calcula mediana e variação sem dividir por zero', () => {
  expect(median([])).toBeNull()
  expect(median([9, 1, 5])).toBe(5)
  expect(change(15, 10)).toBe(50)
  expect(change(15, 0)).toBeNull()
})

it('põe só as recebidas na faixa de horas certa', () => {
  const cells = heatCells([
    msg('2026-12-29T15:59:00', true),
    msg('2026-12-29T15:59:00', false),
  ])
  expect(cells.filter((c) => c.count)).toEqual([{ dow: 1, block: 7, count: 1 }])
  expect(cells[HOUR_BLOCKS + 7].count).toBe(1)
})

describe('discoveries', () => {
  const empty = summarizeReplies([])

  it('fica vazio sem dados', () => {
    expect(
      discoveries({ days: [], messages: [], previous: null, replies: empty, funnel: null }),
    ).toEqual([])
  })

  it('põe quem espera resposta antes do resto', () => {
    const funnel = {
      pipelines: [],
      stages: ['x', 'y'].map((id) => ({ id, name: id, pipelineId: 'p', color: '#000' })),
      deals: [
        { id: '1', stageId: 'x', title: '', value: 100 },
        { id: '2', stageId: 'y', title: '', value: 300 },
      ],
    }
    const cards = discoveries({
      days: [{ day: '2026-12-29', incoming: 30, outgoing: 0, contacts: 0 }],
      messages: [msg('2026-12-29T10:00:00', true)],
      previous: { incoming: 20, outgoing: 0, contacts: 0 },
      replies: empty,
      funnel,
    })
    expect(cards.map((c) => c.kind)).toEqual(['waiting', 'trend', 'stage', 'peak'])
    expect(cards[1]).toMatchObject({ metric: 'incoming', percent: 50 })
    expect(cards[2]).toMatchObject({ stageId: 'y', percent: 75 })
  })
})

describe('treemap', () => {
  it('preenche a área toda, em proporção, sem passar da borda', () => {
    const tiles = treemap(
      [6, 3, 1, 0].map((value) => ({ item: value, value })),
      400,
      250,
    )
    expect(tiles).toHaveLength(3)
    for (const t of tiles) {
      expect(t.w * t.h).toBeCloseTo((t.item / 10) * 400 * 250)
      expect(t.x + t.w).toBeLessThanOrEqual(400.001)
      expect(t.y + t.h).toBeLessThanOrEqual(250.001)
    }
  })

  it('não desenha nada sem valor ou sem espaço', () => {
    expect(treemap([{ item: 1, value: 0 }], 10, 10)).toEqual([])
    expect(treemap([{ item: 1, value: 1 }], 0, 10)).toEqual([])
  })
})
