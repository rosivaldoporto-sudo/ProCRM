// ============================================================
// Avisos agendados — regras puras de recorrência e validação.
// Sem I/O: tudo aqui é testável isoladamente.
//
// Todas as recorrências são aritméticas a partir de start_at (um
// instante absoluto), então não dependem de fuso nem de horário de
// verão: "todo dia às 09:00 de Brasília" é start_at às 12:00Z com
// período de 1 dia.
// ============================================================

export const SCHEDULE_KINDS = ['once', 'interval_hours', 'daily', 'every_days'] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];

export interface ScheduleSpec {
  kind: ScheduleKind;
  /** Horas (interval_hours) ou dias (every_days). Vazio para once/daily. */
  intervalValue: number | null;
  startAt: Date;
  endsAt: Date | null;
  maxRuns: number | null;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Duração de um passo da recorrência, em ms. null para envio único. */
export function periodMs(kind: ScheduleKind, intervalValue: number | null): number | null {
  switch (kind) {
    case 'once':
      return null;
    case 'daily':
      return DAY_MS;
    case 'interval_hours':
      return (intervalValue ?? 0) * HOUR_MS;
    case 'every_days':
      return (intervalValue ?? 0) * DAY_MS;
  }
}

/**
 * Próxima execução depois de `scheduledFor` (o horário que acabou de
 * ser processado). Se o worker ficou parado e o próximo horário já
 * passou, pula as execuções perdidas e cai no primeiro horário futuro
 * da série — evita rajada de mensagens atrasadas.
 *
 * Retorna null quando a série terminou (envio único, fim, ou limite de
 * execuções atingido).
 */
export function computeNextRun(
  spec: ScheduleSpec,
  scheduledFor: Date,
  runCountAfter: number,
  now: Date,
): Date | null {
  if (spec.maxRuns !== null && runCountAfter >= spec.maxRuns) return null;
  const step = periodMs(spec.kind, spec.intervalValue);
  if (step === null) return null;

  let next = scheduledFor.getTime() + step;
  if (next <= now.getTime()) {
    // Pula as execuções perdidas: próximo múltiplo do período depois de agora.
    const missed = Math.floor((now.getTime() - spec.startAt.getTime()) / step) + 1;
    next = spec.startAt.getTime() + missed * step;
  }
  if (spec.endsAt && next > spec.endsAt.getTime()) return null;
  return new Date(next);
}

export interface NoticeInput {
  name: string;
  messageText: string;
  sendToGroup: boolean;
  groupJid: string | null;
  groupName: string | null;
  sendToPrivate: boolean;
  privatePhone: string | null;
  privateName: string | null;
  mentions: Array<{ phone: string; name: string }>;
  schedule: ScheduleSpec;
}

export const LIMITS = {
  nameMax: 120,
  messageMax: 4000,
  mentionsMax: 50,
  intervalHoursMax: 8760,
  intervalDaysMax: 365,
  maxRunsMax: 100000,
} as const;

/** Normaliza telefone para dígitos com DDI. Retorna null se inválido. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

/** JID de grupo do WhatsApp (termina em @g.us). */
export function isGroupJid(value: string | null | undefined): boolean {
  return !!value && /^[0-9-]+@g\.us$/.test(value.trim());
}

/**
 * Valida a entrada completa. Retorna a lista de erros em português
 * (vazia = válido). Não toca no banco.
 */
export function validateNoticeInput(input: NoticeInput): string[] {
  const errors: string[] = [];
  const name = input.name.trim();
  const text = input.messageText.trim();

  if (!name || name.length > LIMITS.nameMax) errors.push('Informe um nome de até 120 caracteres.');
  if (!text) errors.push('Escreva a mensagem.');
  if (text.length > LIMITS.messageMax) errors.push('A mensagem passou de 4000 caracteres.');

  if (!input.sendToGroup && !input.sendToPrivate) {
    errors.push('Escolha pelo menos um destino: grupo, privado ou os dois.');
  }
  if (input.sendToGroup && !isGroupJid(input.groupJid)) {
    errors.push('Escolha um grupo da lista.');
  }
  if (input.sendToPrivate && !normalizePhone(input.privatePhone)) {
    errors.push('Informe o telefone com DDI e DDD (ex.: 5571999999999).');
  }
  if (input.mentions.length > LIMITS.mentionsMax) {
    errors.push(`Você pode marcar no máximo ${LIMITS.mentionsMax} pessoas.`);
  }
  if (input.mentions.some((m) => !normalizePhone(m.phone))) {
    errors.push('Há um participante marcado com telefone inválido.');
  }

  const s = input.schedule;
  if (Number.isNaN(s.startAt.getTime())) errors.push('Data de início inválida.');
  if (s.kind === 'interval_hours') {
    if (!s.intervalValue || s.intervalValue < 1 || s.intervalValue > LIMITS.intervalHoursMax) {
      errors.push('Informe um intervalo de horas válido (mínimo 1).');
    }
  }
  if (s.kind === 'every_days') {
    if (!s.intervalValue || s.intervalValue < 1 || s.intervalValue > LIMITS.intervalDaysMax) {
      errors.push('Informe um intervalo de dias válido (mínimo 1).');
    }
  }
  if (s.endsAt && s.endsAt.getTime() <= s.startAt.getTime()) {
    errors.push('A data de término deve ser depois do início.');
  }
  if (s.maxRuns !== null && (s.maxRuns < 1 || s.maxRuns > LIMITS.maxRunsMax)) {
    errors.push('Limite de execuções inválido.');
  }
  return errors;
}

/**
 * Texto final enviado: as marcações (@telefone) vão no início da
 * mensagem, que é como o WhatsApp exibe a menção. Só se aplica a grupo.
 */
export function buildOutgoingText(messageText: string, mentionPhones: string[]): string {
  if (mentionPhones.length === 0) return messageText;
  const tags = mentionPhones.map((p) => `@${p}`).join(' ');
  return `${tags}\n${messageText}`;
}

/**
 * Primeira execução que ainda não passou, a partir de `now`. Para série
 * recorrente que começou no passado, avança para o próximo horário da
 * série. Envio único no passado retorna null (a UI deve recusar).
 */
export function firstFutureRun(spec: ScheduleSpec, now: Date): Date | null {
  if (spec.startAt.getTime() > now.getTime()) return spec.startAt;
  const step = periodMs(spec.kind, spec.intervalValue);
  if (step === null) return null;
  const n = Math.floor((now.getTime() - spec.startAt.getTime()) / step) + 1;
  const next = new Date(spec.startAt.getTime() + n * step);
  if (spec.endsAt && next.getTime() > spec.endsAt.getTime()) return null;
  if (spec.maxRuns !== null && spec.maxRuns < 1) return null;
  return next;
}
