import {
  SCHEDULE_KINDS,
  firstFutureRun,
  normalizePhone,
  normalizeWeekdays,
  validateNoticeInput,
  type NoticeInput,
  type ScheduleKind,
} from './schedule'

// ============================================================
// Lê o corpo JSON de criar/editar aviso e devolve o registro pronto
// para gravar, ou a lista de erros para mostrar ao usuário.
// ============================================================

export interface NoticeRecord {
  name: string
  message_text: string
  message_texts: string[]
  send_to_group: boolean
  group_jid: string | null
  group_name: string | null
  send_to_private: boolean
  private_phone: string | null
  private_name: string | null
  mentions: Array<{ phone: string; name: string }>
  mention_all: boolean
  schedule_kind: ScheduleKind
  interval_value: number | null
  weekdays: number[] | null
  start_at: string
  next_run_at: string
  ends_at: string | null
  max_runs: number | null
}

export type ParseResult =
  | { ok: true; record: NoticeRecord }
  | { ok: false; errors: string[] }

/** Lista de mensagens do aviso; aceita `messages` (lista) ou `messageText` (única). */
function messageList(b: Record<string, unknown>): string[] {
  const raw = Array.isArray(b.messages) ? b.messages : [b.messageText]
  return raw.map((m) => str(m).trim()).filter(Boolean)
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function optStr(v: unknown): string | null {
  const s = str(v).trim()
  return s ? s : null
}

function optDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === '') return null
  const d = new Date(String(v))
  return Number.isNaN(d.getTime()) ? new Date(Number.NaN) : d
}

export function parseNoticeBody(body: unknown, now: Date): ParseResult {
  if (!body || typeof body !== 'object') {
    return { ok: false, errors: ['Corpo da requisição inválido.'] }
  }
  const b = body as Record<string, unknown>

  const kind = str(b.scheduleKind) as ScheduleKind
  if (!SCHEDULE_KINDS.includes(kind)) {
    return { ok: false, errors: ['Escolha um tipo de repetição válido.'] }
  }

  const intervalRaw = b.intervalValue
  const intervalValue =
    intervalRaw === null || intervalRaw === undefined || intervalRaw === ''
      ? null
      : Number(intervalRaw)

  const maxRunsRaw = b.maxRuns
  const maxRuns =
    maxRunsRaw === null || maxRunsRaw === undefined || maxRunsRaw === ''
      ? null
      : Number(maxRunsRaw)

  const startAt = optDate(b.startAt) ?? new Date(Number.NaN)
  const endsAt = optDate(b.endsAt)

  const rawMentions = Array.isArray(b.mentions) ? b.mentions : []
  const mentions: Array<{ phone: string; name: string }> = []
  for (const m of rawMentions) {
    if (!m || typeof m !== 'object') continue
    const item = m as Record<string, unknown>
    const phone = normalizePhone(str(item.phone)) ?? str(item.phone)
    mentions.push({ phone, name: str(item.name).trim() || phone })
  }

  const privatePhone = normalizePhone(str(b.privatePhone))

  const input: NoticeInput = {
    name: str(b.name).trim(),
    messageText: '',
    messages: messageList(b),
    sendToGroup: b.sendToGroup === true,
    groupJid: optStr(b.groupJid),
    groupName: optStr(b.groupName),
    sendToPrivate: b.sendToPrivate === true,
    privatePhone: privatePhone,
    privateName: optStr(b.privateName),
    mentions,
    mentionAll: b.mentionAll === true && b.sendToGroup === true,
    schedule: {
      kind,
      intervalValue: Number.isFinite(intervalValue as number) ? (intervalValue as number) : null,
      weekdays: kind === 'weekly' ? normalizeWeekdays(b.weekdays) : null,
      startAt,
      endsAt: endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt : null,
      maxRuns: Number.isFinite(maxRuns as number) ? (maxRuns as number) : null,
    },
  }

  const errors = validateNoticeInput(input)
  if (!input.sendToGroup) {
    input.groupJid = null
  }
  if (!input.sendToPrivate) {
    input.privatePhone = null
  }

  if (errors.length === 0 && kind === 'once' && startAt.getTime() < now.getTime() - 60_000) {
    errors.push('A data de envio já passou. Escolha um horário futuro.')
  }

  let nextRun: Date | null = null
  if (errors.length === 0) {
    nextRun = firstFutureRun(input.schedule, now)
    if (!nextRun) {
      errors.push('Esta repetição não tem mais execuções a partir de agora. Ajuste o término.')
    }
  }

  if (errors.length > 0 || !nextRun) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    record: {
      name: input.name,
      message_text: input.messages[0] ?? '',
      message_texts: input.messages,
      send_to_group: input.sendToGroup,
      group_jid: input.groupJid,
      group_name: input.groupName,
      send_to_private: input.sendToPrivate,
      private_phone: input.privatePhone,
      private_name: input.privateName,
      mentions: input.mentions,
      mention_all: input.mentionAll,
      schedule_kind: kind,
      interval_value:
        kind === 'interval_hours' || kind === 'every_days' || kind === 'weekly'
          ? input.schedule.intervalValue
          : null,
      weekdays: kind === 'weekly' ? input.schedule.weekdays : null,
      start_at: startAt.toISOString(),
      next_run_at: nextRun.toISOString(),
      ends_at: input.schedule.endsAt ? input.schedule.endsAt.toISOString() : null,
      max_runs: input.schedule.maxRuns,
    },
  }
}
