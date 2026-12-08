import { describe, expect, it } from 'vitest'
import {
  buildOutgoingText,
  pickMessage,
  computeNextRun,
  firstFutureRun,
  isGroupJid,
  normalizePhone,
  validateNoticeInput,
  type NoticeInput,
  type ScheduleSpec,
} from './schedule'
import { parseNoticeBody } from './parse'

const H = 3600_000
const at = (iso: string) => new Date(iso)

function spec(partial: Partial<ScheduleSpec> & Pick<ScheduleSpec, 'kind'>): ScheduleSpec {
  return {
    intervalValue: null,
    weekdays: null,
    startAt: at('2026-12-10T12:00:00Z'),
    endsAt: null,
    maxRuns: null,
    ...partial,
  }
}

describe('computeNextRun', () => {
  it('envio único não tem próxima execução', () => {
    const s = spec({ kind: 'once' })
    expect(computeNextRun(s, s.startAt, 1, at('2026-12-10T12:00:01Z'))).toBeNull()
  })

  it('diário avança 24h', () => {
    const s = spec({ kind: 'daily' })
    const next = computeNextRun(s, s.startAt, 1, at('2026-12-10T12:00:05Z'))
    expect(next?.toISOString()).toBe('2026-12-11T12:00:00.000Z')
  })

  it('a cada 6 horas', () => {
    const s = spec({ kind: 'interval_hours', intervalValue: 6 })
    const next = computeNextRun(s, s.startAt, 1, at('2026-12-10T12:01:00Z'))
    expect(next?.toISOString()).toBe('2026-12-10T18:00:00.000Z')
  })

  it('dias alternados (every_days = 2)', () => {
    const s = spec({ kind: 'every_days', intervalValue: 2 })
    const next = computeNextRun(s, s.startAt, 1, at('2026-12-10T12:01:00Z'))
    expect(next?.toISOString()).toBe('2026-12-12T12:00:00.000Z')
  })

  it('pula execuções perdidas quando o worker ficou parado', () => {
    const s = spec({ kind: 'daily' })
    // Último horário processado foi dia 10; agora é dia 13 às 13:00.
    const next = computeNextRun(s, s.startAt, 1, at('2026-12-13T13:00:00Z'))
    expect(next?.toISOString()).toBe('2026-12-14T12:00:00.000Z')
  })

  it('para no fim da série', () => {
    const s = spec({ kind: 'daily', endsAt: at('2026-12-10T20:00:00Z') })
    expect(computeNextRun(s, s.startAt, 1, at('2026-12-10T12:00:05Z'))).toBeNull()
  })

  it('para no limite de execuções', () => {
    const s = spec({ kind: 'daily', maxRuns: 3 })
    expect(computeNextRun(s, s.startAt, 3, at('2026-12-10T12:00:05Z'))).toBeNull()
    expect(computeNextRun(s, s.startAt, 2, at('2026-12-10T12:00:05Z'))).not.toBeNull()
  })
})

describe('semanal, quinzenal e mensal (horário de Brasília)', () => {
  // 2026-12-07 é segunda-feira. 09:00 em Brasília = 12:00Z.
  const weekly = (weekdays: number[], interval = 1, startAt = '2026-12-07T12:00:00Z'): ScheduleSpec =>
    spec({ kind: 'weekly', intervalValue: interval, weekdays, startAt: at(startAt) })

  it('semanal em segundas e sextas: segunda → sexta → segunda', () => {
    const s = weekly([1, 5])
    const n1 = computeNextRun(s, s.startAt, 1, at('2026-12-07T12:00:01Z'))
    expect(n1?.toISOString()).toBe('2026-12-11T12:00:00.000Z') // sexta
    const n2 = computeNextRun(s, n1!, 2, at('2026-12-11T12:00:01Z'))
    expect(n2?.toISOString()).toBe('2026-12-14T12:00:00.000Z') // segunda
  })

  it('quinzenal: pula a semana seguinte', () => {
    const s = weekly([1], 2)
    const n1 = computeNextRun(s, s.startAt, 1, at('2026-12-07T12:00:01Z'))
    expect(n1?.toISOString()).toBe('2026-12-21T12:00:00.000Z')
  })

  it('primeiro envio cai no próximo dia escolhido a partir do início', () => {
    // Início numa quarta; dias escolhidos: segunda e sexta.
    const s = weekly([1, 5], 1, '2026-12-09T12:00:00Z')
    expect(firstFutureRun(s, at('2026-12-08T00:00:00Z'))?.toISOString()).toBe('2026-12-11T12:00:00.000Z')
  })

  it('sem dias escolhidos não há envio', () => {
    const s = weekly([])
    expect(firstFutureRun(s, at('2026-12-08T00:00:00Z'))).toBeNull()
  })

  it('mensal: mesmo dia do mês', () => {
    // Início 10/12 09:00 BRT.
    const s = spec({ kind: 'monthly', startAt: at('2026-12-10T12:00:00Z') })
    const n1 = computeNextRun(s, s.startAt, 1, at('2026-12-10T12:00:01Z'))
    expect(n1?.toISOString()).toBe('2027-01-10T12:00:00.000Z')
  })

  it('mensal no dia 31 usa o último dia em meses curtos', () => {
    const s = spec({ kind: 'monthly', startAt: at('2026-01-31T12:00:00Z') })
    const n1 = computeNextRun(s, s.startAt, 1, at('2026-01-31T12:00:01Z'))
    expect(n1?.toISOString()).toBe('2026-02-28T12:00:00.000Z')
  })
})

describe('firstFutureRun', () => {
  it('início no futuro vale como está', () => {
    const s = spec({ kind: 'once', startAt: at('2026-12-20T12:00:00Z') })
    expect(firstFutureRun(s, at('2026-12-10T00:00:00Z'))?.toISOString()).toBe('2026-12-20T12:00:00.000Z')
  })

  it('série iniciada no passado avança para o próximo horário', () => {
    const s = spec({ kind: 'daily' })
    expect(firstFutureRun(s, at('2026-12-10T15:00:00Z'))?.toISOString()).toBe('2026-12-11T12:00:00.000Z')
  })

  it('envio único no passado não tem próxima execução', () => {
    const s = spec({ kind: 'once' })
    expect(firstFutureRun(s, at('2026-12-11T00:00:00Z'))).toBeNull()
  })
})

describe('telefones e JID', () => {
  it('normaliza telefone para dígitos com DDI', () => {
    expect(normalizePhone('+55 (71) 99999-9999')).toBe('5571999999999')
    expect(normalizePhone('123')).toBeNull()
    expect(normalizePhone('')).toBeNull()
  })

  it('reconhece JID de grupo', () => {
    expect(isGroupJid('120363153742561022@g.us')).toBe(true)
    expect(isGroupJid('5571999999999@s.whatsapp.net')).toBe(false)
    expect(isGroupJid(null)).toBe(false)
  })
})

describe('buildOutgoingText', () => {
  it('põe as menções no início', () => {
    expect(buildOutgoingText('Reunião às 9h', ['5571999999999', '5571888888888'])).toBe(
      '@5571999999999 @5571888888888\nReunião às 9h',
    )
  })
  it('sem menções devolve o texto original', () => {
    expect(buildOutgoingText('Oi', [])).toBe('Oi')
  })
  it('marcar todos põe @all no início do texto', () => {
    expect(buildOutgoingText('Oi', [], true)).toBe('@all\nOi')
    expect(buildOutgoingText('Oi', ['5571999999999'], true)).toBe('@all @5571999999999\nOi')
  })
})

function baseInput(over: Partial<NoticeInput> = {}): NoticeInput {
  return {
    name: 'Lembrete',
    mentionAll: false,
    messageText: 'Pagar fornecedor',
    messages: ['Pagar fornecedor'],
    sendToGroup: true,
    groupJid: '120363153742561022@g.us',
    groupName: 'Equipe',
    sendToPrivate: false,
    privatePhone: null,
    privateName: null,
    mentions: [],
    schedule: spec({ kind: 'daily' }),
    ...over,
  }
}

describe('validateNoticeInput', () => {
  it('aceita entrada válida', () => {
    expect(validateNoticeInput(baseInput())).toEqual([])
  })
  it('exige ao menos um destino', () => {
    expect(validateNoticeInput(baseInput({ sendToGroup: false }))).toContain(
      'Escolha pelo menos um destino: grupo, privado ou os dois.',
    )
  })
  it('exige telefone quando o privado está marcado', () => {
    const errs = validateNoticeInput(baseInput({ sendToPrivate: true, privatePhone: '12' }))
    expect(errs.some((e) => e.includes('DDI'))).toBe(true)
  })
  it('exige intervalo em horas quando o tipo é interval_hours', () => {
    const errs = validateNoticeInput(baseInput({ schedule: spec({ kind: 'interval_hours', intervalValue: 0 }) }))
    expect(errs.some((e) => e.includes('horas'))).toBe(true)
  })
})

describe('parseNoticeBody', () => {
  const now = at('2026-12-08T10:00:00Z')
  const body = {
    name: 'Cobrança',
    messageText: 'Lembrar os clientes',
    messages: ['Lembrar os clientes'],
    sendToGroup: true,
    groupJid: '120363153742561022@g.us',
    groupName: 'Equipe',
    sendToPrivate: true,
    privatePhone: '+55 71 99999-9999',
    mentions: [{ phone: '55 71 98888-8888', name: 'Ana' }],
    scheduleKind: 'every_days',
    intervalValue: 2,
    startAt: '2026-12-09T09:00:00-03:00',
    endsAt: null,
    maxRuns: null,
  }

  it('monta o registro normalizado (grupo + privado + menção)', () => {
    const r = parseNoticeBody(body, now)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.record.private_phone).toBe('5571999999999')
    expect(r.record.mentions).toEqual([{ phone: '5571988888888', name: 'Ana' }])
    expect(r.record.interval_value).toBe(2)
    expect(r.record.next_run_at).toBe('2026-12-09T12:00:00.000Z')
  })

  it('descarta destino que não foi marcado', () => {
    const r = parseNoticeBody({ ...body, sendToPrivate: false }, now)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.record.private_phone).toBeNull()
  })

  it('recusa envio único no passado', () => {
    const r = parseNoticeBody({ ...body, scheduleKind: 'once', startAt: '2026-12-01T09:00:00-03:00' }, now)
    expect(r.ok).toBe(false)
  })

  it('recusa tipo de repetição desconhecido', () => {
    const r = parseNoticeBody({ ...body, scheduleKind: 'hourly_forever' }, now)
    expect(r.ok).toBe(false)
  })
})

describe('pickMessage', () => {
  it('lista vazia devolve string vazia', () => {
    expect(pickMessage([])).toBe('')
  })
  it('uma mensagem é sempre a mesma', () => {
    expect(pickMessage(['Oi'], () => 0.99)).toBe('Oi')
  })
  it('sorteia de forma uniforme entre as mensagens', () => {
    const msgs = ['A', 'B', 'C']
    expect(pickMessage(msgs, () => 0)).toBe('A')
    expect(pickMessage(msgs, () => 0.5)).toBe('B')
    expect(pickMessage(msgs, () => 0.999)).toBe('C')
  })
})
