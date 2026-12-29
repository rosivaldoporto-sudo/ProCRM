import type { AutomationTriggerType } from '@/types'

export interface TriggerMeta {
  /** Translation key suffix — use t(`triggers.${key}.label`) in UI. */
  i18nKey: string
  /** Tailwind classes for the Badge pill on the list row. */
  pillClass: string
}

export const TRIGGER_META: Record<AutomationTriggerType, TriggerMeta> = {
  new_message_received: {
    i18nKey: 'new_message_received',
    pillClass: 'border-info/30 bg-info/10 text-info-ink',
  },
  first_inbound_message: {
    i18nKey: 'first_inbound_message',
    pillClass: 'border-success/30 bg-success/10 text-success-ink',
  },
  keyword_match: {
    i18nKey: 'keyword_match',
    pillClass: 'border-info/30 bg-info/10 text-info-ink',
  },
  new_contact_created: {
    i18nKey: 'new_contact_created',
    pillClass: 'border-primary/30 bg-primary/10 text-primary',
  },
  conversation_assigned: {
    i18nKey: 'conversation_assigned',
    pillClass: 'border-info/30 bg-info/10 text-info-ink',
  },
  tag_added: {
    i18nKey: 'tag_added',
    pillClass: 'border-warning/30 bg-warning/10 text-warning-ink',
  },
  time_based: {
    i18nKey: 'time_based',
    pillClass: 'border-border bg-muted text-muted-foreground',
  },
  interactive_reply: {
    i18nKey: 'interactive_reply',
    pillClass: 'border-warning/30 bg-warning/10 text-warning-ink',
  },
}

export function triggerMeta(t: AutomationTriggerType | string): TriggerMeta {
  return (
    TRIGGER_META[t as AutomationTriggerType] ?? {
      i18nKey: t,
      pillClass: 'border-border bg-muted text-muted-foreground',
    }
  )
}

/**
 * Format a relative timestamp using translation keys.
 * Pass a `t` function from the "Automations.list" or "Automations.logs" namespace.
 */
export function formatRelative(
  iso: string | null | undefined,
  t: (key: string, params?: Record<string, string | number | Date>) => string,
): string {
  if (!iso) return t('relativeNever')
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return t('relativeNever')
  const diffSec = Math.round((Date.now() - then) / 1000)
  if (diffSec < 60) return t('relativeJustNow')
  if (diffSec < 3600) return t('relativeMinutesAgo', { count: Math.floor(diffSec / 60) })
  if (diffSec < 86400) return t('relativeHoursAgo', { count: Math.floor(diffSec / 3600) })
  if (diffSec < 2_592_000) return t('relativeDaysAgo', { count: Math.floor(diffSec / 86400) })
  return new Date(iso).toLocaleDateString('pt-BR')
}
