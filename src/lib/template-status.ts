/**
 * Shared display config for message_templates.status.
 *
 * The DB stores Meta's raw enum (DRAFT / APPROVED / PENDING / REJECTED /
 * PAUSED / DISABLED / IN_APPEAL / PENDING_DELETION) — the UI maps it to
 * a human label + dark-theme badge classes here so the template manager,
 * inbox picker, and broadcast picker stay aligned.
 */

import type { MessageTemplateStatus } from '@/types';

export interface TemplateStatusDisplay {
  label: string;
  classes: string;
}

export const templateStatusConfig: Record<
  MessageTemplateStatus,
  TemplateStatusDisplay
> = {
  DRAFT: {
    label: 'Rascunho',
    classes: 'bg-muted text-muted-foreground border-border',
  },
  PENDING: {
    label: 'Pendente',
    classes: 'bg-warning/20 text-warning-ink border-warning/30',
  },
  APPROVED: {
    label: 'Aprovado',
    classes: 'bg-primary/20 text-primary border-primary/30',
  },
  REJECTED: {
    label: 'Rejeitado',
    classes: 'bg-destructive/20 text-destructive border-destructive/30',
  },
  PAUSED: {
    label: 'Pausado',
    classes: 'bg-warning/20 text-warning-ink border-warning/30',
  },
  DISABLED: {
    label: 'Desativado',
    classes: 'bg-destructive/10 text-destructive border-destructive/40',
  },
  IN_APPEAL: {
    label: 'Em recurso',
    classes: 'bg-info/20 text-info-ink border-info/30',
  },
  PENDING_DELETION: {
    label: 'Exclusão pendente',
    classes: 'bg-muted text-muted-foreground border-border',
  },
};
