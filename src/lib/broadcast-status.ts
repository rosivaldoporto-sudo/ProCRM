/**
 * Shared status badge config for broadcasts + recipients.
 *
 * Previously `statusConfig` was defined inline in both
 * /transmissoes/page.tsx and /transmissoes/[id]/page.tsx with slight
 * drift risk. One source of truth now.
 *
 * Badge shape: bg-*-500/10 + text-*-400 + border-*-500/20. The
 * translucent fills sit fine on both light and dark surfaces; neutral
 * statuses use text-muted-foreground so the label stays legible in
 * light mode (a solid slate-400 would be too faint on white).
 */

import type { BroadcastStatus, RecipientStatus } from "@/types";

export interface StatusDisplay {
  /**
   * Key under `Broadcasts.status` in messages/pt-BR.json. The dashboard
   * activity feed prints it untranslated, so it stays readable Portuguese.
   */
  label: string;
  classes: string;
  /**
   * Set true for statuses that should pulse in the UI to convey
   * "live / in-flight" — currently only `sending`.
   */
  pulse?: boolean;
}

export const broadcastStatusConfig: Record<BroadcastStatus, StatusDisplay> = {
  draft: {
    label: "rascunho",
    classes: "bg-foreground/10 text-muted-foreground border-foreground/20",
  },
  scheduled: {
    label: "agendada",
    classes: "bg-info/10 text-info-ink border-info/20",
  },
  sending: {
    label: "enviando",
    classes: "bg-warning/10 text-warning-ink border-warning/20",
    pulse: true,
  },
  sent: {
    label: "enviada",
    classes: "bg-success/10 text-success-ink border-success/20",
  },
  failed: {
    label: "falhou",
    classes: "bg-destructive/10 text-destructive border-destructive/20",
  },
};

export const recipientStatusConfig: Record<RecipientStatus, StatusDisplay> = {
  pending: {
    label: "pendente",
    classes: "bg-foreground/10 text-muted-foreground border-foreground/20",
  },
  sent: {
    label: "enviada",
    classes: "bg-info/10 text-info-ink border-info/20",
  },
  delivered: {
    label: "entregue",
    classes: "bg-success/10 text-success-ink border-success/20",
  },
  read: {
    label: "lida",
    classes: "bg-success/10 text-success-ink border-success/20",
  },
  replied: {
    label: "respondida",
    classes: "bg-info/10 text-info-ink border-info/20",
  },
  failed: {
    label: "falhou",
    classes: "bg-destructive/10 text-destructive border-destructive/20",
  },
};

/**
 * Tolerant lookup — callers often have a generic string status
 * coming from Supabase. Falls back to the "draft" / "pending"
 * entry so the UI never crashes on an unknown value.
 */
export function getBroadcastStatus(status: string): StatusDisplay {
  return (
    broadcastStatusConfig[status as BroadcastStatus] ??
    broadcastStatusConfig.draft
  );
}

export function getRecipientStatus(status: string): StatusDisplay {
  return (
    recipientStatusConfig[status as RecipientStatus] ??
    recipientStatusConfig.pending
  );
}
