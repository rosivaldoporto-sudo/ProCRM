// ============================================================
// Avisos agendados — regras puras de recorrência e validação.
// Sem I/O: tudo aqui é testável isoladamente.
//
// Horários e dias são sempre de Brasília (UTC-3). O Brasil não usa
// horário de verão desde 2019, então o deslocamento é fixo.
//
//   once           — uma única vez em start_at
//   interval_hours — a cada N horas a partir de start_at
//   daily          — todo dia no mesmo horário
//   every_days     — a cada N dias a partir de start_at
//   weekly         — nos dias da semana escolhidos, a cada N semanas
//                    (N = 1 semanal, N = 2 quinzenal)
//   monthly        — todo mês, no mesmo dia do mês de start_at
// ============================================================

export const SCHEDULE_KINDS = [
  'once',
  'interval_hours',
  'daily',
  'every_days',
  'weekly',
  'monthly',
] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];

export interface ScheduleSpec {
  kind: ScheduleKind;
  /** Horas (interval_hours), dias (every_days) ou semanas (weekly). */
  intervalValue: number | null;
  /** Dias da semana (0 = domingo … 6 = sábado). Só para weekly. */
  weekdays: number[] | null;
  startAt: Date;
  endsAt: Date | null;
  maxRuns: number | null;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Brasília = UTC-3. */
const BRT_OFFSET_MS = 3 * HOUR_MS;

/** Duração de um passo, em ms, para recorrências por intervalo fixo. */
export function periodMs(kind: ScheduleKind, intervalValue: number | null): number | null {
  switch (kind) {
    case 'once':
    case 'weekly':
    case 'monthly':
      return null;
    case 'daily':
      return DAY_MS;
    case 'interval_hours':
      return (intervalValue ?? 0) * HOUR_MS;
    case 'every_days':
      return (intervalValue ?? 0) * DAY_MS;
  }
}

/** Próxima ocorrência estritamente depois de `after`, ou null. */
export function nextOccurrence(spec: ScheduleSpec, after: Date): Date | null {
  const afterMs = after.getTime();
  const startMs = spec.startAt.getTime();
  const endMs = spec.endsAt ? spec.endsAt.getTime() : Infinity;
  let next: number | null = null;

  if (spec.kind === 'once') {
    next = startMs > afterMs ? startMs : null;
  } else if (spec.kind === 'weekly') {
    next = nextWeekly(spec, afterMs);
  } else if (spec.kind === 'monthly') {
    next = nextMonthly(spec, afterMs);
  } else {
    const step = periodMs(spec.kind, spec.intervalValue);
    if (step === null || step <= 0) return null;
    if (startMs > afterMs) {
      next = startMs;
    } else {
      const n = Math.floor((afterMs - startMs) / step) + 1;
      next = startMs + n * step;
    }
  }

  if (next === null || next > endMs) return null;
  return new Date(next);
}

/**
 * Data/hora de Brasília como milissegundos "de UTC": use getUTC* sobre
 * o valor para ler dia, mês, hora etc. em Brasília.
 */
function toBrtLocal(ms: number): number {
  return ms - BRT_OFFSET_MS;
}

/** Converte um horário local de Brasília (lido como UTC) para o instante real. */
function fromBrtLocal(localMs: number): number {
  return localMs + BRT_OFFSET_MS;
}

function timeOfDayMs(startMs: number): number {
  const local = new Date(toBrtLocal(startMs));
  return (
    local.getUTCHours() * HOUR_MS +
    local.getUTCMinutes() * 60 * 1000 +
    local.getUTCSeconds() * 1000 +
    local.getUTCMilliseconds()
  );
}

function startOfBrtDayMs(ms: number): number {
  const local = new Date(toBrtLocal(ms));
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
}

function nextWeekly(spec: ScheduleSpec, afterMs: number): number | null {
  const interval = spec.intervalValue ?? 1;
  const days = new Set((spec.weekdays ?? []).filter((d) => d >= 0 && d <= 6));
  if (days.size === 0 || interval < 1) return null;

  const startMs = spec.startAt.getTime();
  const startDay = startOfBrtDayMs(startMs);
  // A semana começa na segunda-feira: a contagem do intervalo (semanal ou
  // quinzenal) parte da semana de start_at.
  const startDow = new Date(startDay).getUTCDay();
  const weekStart = startDay - ((startDow + 6) % 7) * DAY_MS;
  const tod = timeOfDayMs(startMs);

  const firstDay = startOfBrtDayMs(Math.max(afterMs, startMs));
  // Limite de segurança: 52 semanas × 7 dias, com folga.
  for (let i = 0; i < 52 * 7 + 14; i++) {
    const dayMs = firstDay + i * DAY_MS;
    const dow = new Date(dayMs).getUTCDay();
    const weeksSince = Math.floor((dayMs - weekStart) / (7 * DAY_MS));
    if (weeksSince % interval !== 0) continue;
    if (!days.has(dow)) continue;
    const candidate = fromBrtLocal(dayMs + tod);
    if (candidate > afterMs && candidate >= startMs) return candidate;
  }
  return null;
}

function nextMonthly(spec: ScheduleSpec, afterMs: number): number | null {
  const startMs = spec.startAt.getTime();
  const start = new Date(toBrtLocal(startMs));
  const startDay = start.getUTCDate();
  const tod = timeOfDayMs(startMs);

  for (let i = 0; i < 240; i++) {
    const y = start.getUTCFullYear();
    const m = start.getUTCMonth() + i;
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    // Meses mais curtos usam o último dia (ex.: dia 31 vira 30 em abril).
    const day = Math.min(startDay, lastDay);
    const candidate = fromBrtLocal(Date.UTC(y, m, day) + tod);
    if (candidate > afterMs && candidate >= startMs) return candidate;
  }
  return null;
}

/**
 * Próxima execução depois do horário que acabou de ser processado.
 * Se o worker ficou parado, pula as execuções perdidas e cai na primeira
 * ocorrência futura — evita rajada de mensagens atrasadas.
 *
 * Retorna null quando a série terminou (envio único, fim da série ou
 * limite de execuções atingido).
 */
export function computeNextRun(
  spec: ScheduleSpec,
  scheduledFor: Date,
  runCountAfter: number,
  now: Date,
): Date | null {
  if (spec.maxRuns !== null && runCountAfter >= spec.maxRuns) return null;
  const after = new Date(Math.max(scheduledFor.getTime(), now.getTime()));
  return nextOccurrence(spec, after);
}

/** Primeira execução que ainda não passou, a partir de `now`. */
export function firstFutureRun(spec: ScheduleSpec, now: Date): Date | null {
  if (spec.maxRuns !== null && spec.maxRuns < 1) return null;
  return nextOccurrence(spec, now);
}

export interface NoticeInput {
  name: string;
  messageText: string;
  /** Mensagens possíveis; uma é sorteada a cada envio. */
  messages: string[];
  sendToGroup: boolean;
  groupJid: string | null;
  groupName: string | null;
  sendToPrivate: boolean;
  privatePhone: string | null;
  privateName: string | null;
  mentions: Array<{ phone: string; name: string }>;
  mentionAll: boolean;
  schedule: ScheduleSpec;
}

export const LIMITS = {
  nameMax: 120,
  messageMax: 4000,
  messagesMax: 20,
  mentionsMax: 50,
  intervalHoursMax: 8760,
  intervalDaysMax: 365,
  intervalWeeksMax: 52,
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

/** Dias da semana válidos, sem repetição, em ordem (0 = domingo). */
export function normalizeWeekdays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<number>();
  for (const v of raw) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 0 && n <= 6) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

/**
 * Valida a entrada completa. Retorna a lista de erros em português
 * (vazia = válido). Não toca no banco.
 */
export function validateNoticeInput(input: NoticeInput): string[] {
  const errors: string[] = [];
  const name = input.name.trim();
  const texts = input.messages.map((m) => m.trim()).filter(Boolean);

  if (!name || name.length > LIMITS.nameMax) errors.push('Informe um nome de até 120 caracteres.');
  if (texts.length === 0) errors.push('Escreva a mensagem.');
  if (texts.length > LIMITS.messagesMax) errors.push(`Você pode cadastrar no máximo ${LIMITS.messagesMax} mensagens.`);
  if (texts.some((t) => t.length > LIMITS.messageMax)) errors.push('A mensagem passou de 4000 caracteres.');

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
  if (s.kind === 'weekly') {
    if (!s.intervalValue || s.intervalValue < 1 || s.intervalValue > LIMITS.intervalWeeksMax) {
      errors.push('Informe a frequência em semanas (mínimo 1).');
    }
    if (!s.weekdays || s.weekdays.length === 0) {
      errors.push('Escolha pelo menos um dia da semana para o envio.');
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
/** Sorteia uma das mensagens (uniforme). Lista vazia devolve string vazia. */
export function pickMessage(messages: string[], random: () => number = Math.random): string {
  if (messages.length === 0) return '';
  const index = Math.floor(random() * messages.length);
  return messages[Math.min(index, messages.length - 1)];
}

export function buildOutgoingText(
  messageText: string,
  mentionPhones: string[],
  mentionAll = false,
): string {
  // WhatsApp só marca todos quando o texto contém @all.
  const tags = [...(mentionAll ? ['@all'] : []), ...mentionPhones.map((p) => `@${p}`)];
  if (tags.length === 0) return messageText;
  const header = tags.join(' ');
  return `${header}\n${messageText}`;
}
