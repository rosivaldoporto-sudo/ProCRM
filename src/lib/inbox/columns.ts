export type InboxColumn = 'list' | 'contact';
export type InboxColumns = Record<InboxColumn, number>;

export const COLUMN_DEFAULT: InboxColumns = { list: 320, contact: 280 };
export const COLUMN_MIN: InboxColumns = { list: 260, contact: 240 };
export const COLUMN_MAX: InboxColumns = { list: 560, contact: 520 };
/** Largura que a conversa não perde para as colunas laterais. */
export const THREAD_MIN = 380;

const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.min(Math.max(value, min), Math.max(min, max)));

/** Limites de uma coluna, dado o espaço total e o tamanho da outra. */
export function columnLimits(
  column: InboxColumn,
  other: number,
  total: number | null
) {
  const min = COLUMN_MIN[column];
  const room = total === null ? Infinity : total - other - THREAD_MIN;
  return { min, max: Math.max(min, Math.min(COLUMN_MAX[column], room)) };
}

/**
 * Ajusta as larguras escolhidas ao espaço da tela. Quando falta lugar para
 * a conversa, encolhe primeiro os dados do contato e depois a lista.
 */
export function fitColumns(
  wanted: InboxColumns,
  total: number | null,
  contactOpen: boolean
): InboxColumns {
  const list = clamp(wanted.list, COLUMN_MIN.list, COLUMN_MAX.list);
  const contact = clamp(wanted.contact, COLUMN_MIN.contact, COLUMN_MAX.contact);
  if (!contactOpen) {
    const { min, max } = columnLimits('list', 0, total);
    return { list: clamp(list, min, max), contact };
  }
  const c = columnLimits('contact', list, total);
  const fitted = clamp(contact, c.min, c.max);
  const l = columnLimits('list', fitted, total);
  return { list: clamp(list, l.min, l.max), contact: fitted };
}

/** Lê o que foi salvo no navegador; qualquer coisa estranha vira o padrão. */
export function parseColumns(raw: string | null): InboxColumns {
  try {
    const saved = JSON.parse(raw ?? '{}');
    const pick = (column: InboxColumn) =>
      Number.isFinite(saved?.[column])
        ? clamp(saved[column], COLUMN_MIN[column], COLUMN_MAX[column])
        : COLUMN_DEFAULT[column];
    return { list: pick('list'), contact: pick('contact') };
  } catch {
    return COLUMN_DEFAULT;
  }
}
