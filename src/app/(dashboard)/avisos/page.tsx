"use client";

import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import {
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Check,
  Copy,
  Clock,
  Loader2,
  Pause,
  Pencil,
  Play,
  Trash2,
  Plus,
  Repeat,
  SlidersHorizontal,
  Users,
  X,
  Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

// ============================================================
// Avisos agendados: lembretes enviados pelo WhatsApp da conta para um
// grupo, para um contato no privado, ou para os dois. Horários e dias
// são de Brasília (UTC-3, sem horário de verão desde 2019).
// ============================================================

const TZ_OFFSET_MS = 3 * 60 * 60 * 1000;
const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAY_LONG = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

/** Tipos de repetição vistos pelo usuário. Viram scheduleKind na API. */
type RepeatKind = "once" | "daily" | "weekly" | "biweekly" | "monthly" | "custom";
type EndMode = "never" | "date" | "count";

type ApiKind = "once" | "interval_hours" | "daily" | "every_days" | "weekly" | "monthly";

interface Mention {
  phone: string;
  name: string;
}

interface Notice {
  id: string;
  name: string;
  message_text: string;
  message_texts: string[] | null;
  send_to_group: boolean;
  group_jid: string | null;
  group_name: string | null;
  send_to_private: boolean;
  private_phone: string | null;
  private_name: string | null;
  mentions: Mention[];
  mention_all: boolean;
  schedule_kind: ApiKind;
  interval_value: number | null;
  weekdays: number[] | null;
  start_at: string;
  next_run_at: string;
  ends_at: string | null;
  max_runs: number | null;
  status: "active" | "paused" | "completed" | "cancelled";
  run_count: number;
  last_error: string | null;
}

interface Group {
  jid: string;
  name: string;
  participantCount: number | null;
}

interface Participant {
  jid: string;
  phone: string;
  name: string;
  isAdmin: boolean;
}

interface FormState {
  name: string;
  messages: string[];
  sendToGroup: boolean;
  groupJid: string;
  groupName: string;
  sendToPrivate: boolean;
  privatePhone: string;
  privateName: string;
  mentions: Mention[];
  mentionAll: boolean;
  repeat: RepeatKind;
  weeks: string; // semanal: a cada N semanas
  weekdays: number[];
  customUnit: "hours" | "days";
  customValue: string;
  startAt: string; // datetime-local, horário de Brasília
  endMode: EndMode;
  endsAt: string;
  maxRuns: string;
}

const REPEAT_OPTIONS: Array<{
  value: RepeatKind;
  label: string;
  hint: string;
  icon: typeof Send;
}> = [
  { value: "once", label: "Uma vez", hint: "Envia apenas no horário marcado", icon: Send },
  { value: "daily", label: "Todo dia", hint: "Mesmo horário, todos os dias", icon: CalendarDays },
  { value: "weekly", label: "Semanal", hint: "Escolha os dias da semana", icon: CalendarRange },
  { value: "biweekly", label: "Quinzenal", hint: "Dias escolhidos, a cada 2 semanas", icon: Repeat },
  { value: "monthly", label: "Mensal", hint: "Mesmo dia do mês", icon: CalendarClock },
  { value: "custom", label: "Personalizado", hint: "A cada X horas ou X dias", icon: SlidersHorizontal },
];

const EMPTY_FORM: FormState = {
  name: "",
  messages: [""],
  sendToGroup: true,
  groupJid: "",
  groupName: "",
  sendToPrivate: false,
  privatePhone: "",
  privateName: "",
  mentions: [],
  mentionAll: false,
  repeat: "once",
  weeks: "1",
  weekdays: [],
  customUnit: "hours",
  customValue: "6",
  startAt: "",
  endMode: "never",
  endsAt: "",
  maxRuns: "",
};

const STATUS_LABEL: Record<Notice["status"], string> = {
  active: "Ativo",
  paused: "Pausado",
  completed: "Concluído",
  cancelled: "Cancelado",
};

/** ISO → valor de datetime-local em horário de Brasília. */
function isoToBrasiliaInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() - TZ_OFFSET_MS);
  return d.toISOString().slice(0, 16);
}

/** datetime-local (Brasília) → ISO com o offset -03:00. */
function brasiliaInputToIso(value: string): string | null {
  if (!value) return null;
  return new Date(`${value}:00-03:00`).toISOString();
}

function formatBrasilia(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Hora (HH:MM) de Brasília de um valor datetime-local. */
function timeOf(value: string): string {
  return value && value.length >= 16 ? value.slice(11, 16) : "";
}

/** Dia do mês de um valor datetime-local. */
function dayOf(value: string): number | null {
  if (!value || value.length < 10) return null;
  return Number(value.slice(8, 10));
}

/** Dia da semana (0–6) de um valor datetime-local, lido como data de Brasília. */
function weekdayOf(value: string): number | null {
  if (!value || value.length < 10) return null;
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function joinDays(days: number[]): string {
  const names = days.map((d) => WEEKDAY_SHORT[d]);
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

function repeatDescription(form: FormState): string {
  const time = timeOf(form.startAt);
  const at = time ? ` às ${time}` : "";
  switch (form.repeat) {
    case "once":
      return `Uma única vez${at}`;
    case "daily":
      return `Todo dia${at}`;
    case "weekly":
    case "biweekly": {
      const every = form.repeat === "biweekly" ? "a cada 2 semanas" : Number(form.weeks) > 1 ? `a cada ${form.weeks} semanas` : "toda semana";
      const days = form.weekdays.length ? ` nas ${joinDays(form.weekdays)}` : "";
      return `${every[0].toUpperCase()}${every.slice(1)}${days}${at}`;
    }
    case "monthly": {
      const day = dayOf(form.startAt);
      return day ? `Todo dia ${day} de cada mês${at}` : `Todo mês${at}`;
    }
    case "custom":
      return form.customUnit === "hours"
        ? `A cada ${form.customValue || "?"} hora(s)`
        : `A cada ${form.customValue || "?"} dia(s)`;
  }
}

function describeSchedule(n: Notice): string {
  switch (n.schedule_kind) {
    case "once":
      return `Uma vez em ${formatBrasilia(n.start_at)}`;
    case "daily":
      return `Todo dia, a partir de ${formatBrasilia(n.start_at)}`;
    case "weekly": {
      const days = (n.weekdays ?? []).map((d) => WEEKDAY_SHORT[d]).join(", ");
      const every = n.interval_value === 2 ? "Quinzenal" : n.interval_value && n.interval_value > 1 ? `A cada ${n.interval_value} semanas` : "Semanal";
      return `${every}${days ? ` · ${days}` : ""} · início ${formatBrasilia(n.start_at)}`;
    }
    case "monthly":
      return `Todo dia ${dayOf(isoToBrasiliaInput(n.start_at)) ?? ""} de cada mês · início ${formatBrasilia(n.start_at)}`;
    case "interval_hours":
      return `A cada ${n.interval_value} hora(s), a partir de ${formatBrasilia(n.start_at)}`;
    case "every_days":
      return `A cada ${n.interval_value} dia(s), a partir de ${formatBrasilia(n.start_at)}`;
  }
}

function noticeToForm(n: Notice): FormState {
  let repeat: RepeatKind = "custom";
  let weeks = "1";
  let customUnit: "hours" | "days" = "hours";
  let customValue = n.interval_value ? String(n.interval_value) : "6";
  switch (n.schedule_kind) {
    case "once":
      repeat = "once";
      break;
    case "daily":
      repeat = "daily";
      break;
    case "weekly":
      repeat = n.interval_value === 2 ? "biweekly" : "weekly";
      weeks = String(n.interval_value ?? 1);
      break;
    case "monthly":
      repeat = "monthly";
      break;
    case "interval_hours":
      customUnit = "hours";
      break;
    case "every_days":
      customUnit = "days";
      break;
  }
  if (n.schedule_kind === "interval_hours" || n.schedule_kind === "every_days") {
    customValue = String(n.interval_value ?? customValue);
  }
  const endMode: EndMode = n.ends_at ? "date" : n.max_runs ? "count" : "never";
  return {
    name: n.name,
    messages: n.message_texts?.length ? n.message_texts : [n.message_text],
    sendToGroup: n.send_to_group,
    groupJid: n.group_jid ?? "",
    groupName: n.group_name ?? "",
    sendToPrivate: n.send_to_private,
    privatePhone: n.private_phone ?? "",
    privateName: n.private_name ?? "",
    mentions: n.mentions ?? [],
    mentionAll: n.mention_all === true,
    repeat,
    weeks,
    weekdays: n.weekdays ?? [],
    customUnit,
    customValue,
    startAt: isoToBrasiliaInput(n.start_at),
    endMode,
    endsAt: isoToBrasiliaInput(n.ends_at),
    maxRuns: n.max_runs ? String(n.max_runs) : "",
  };
}

/** Converte o formulário no corpo que a API espera. */
function formToPayload(form: FormState) {
  let scheduleKind: ApiKind = "once";
  let intervalValue: number | null = null;
  switch (form.repeat) {
    case "once":
      scheduleKind = "once";
      break;
    case "daily":
      scheduleKind = "daily";
      break;
    case "weekly":
      scheduleKind = "weekly";
      intervalValue = Number(form.weeks) || 1;
      break;
    case "biweekly":
      scheduleKind = "weekly";
      intervalValue = 2;
      break;
    case "monthly":
      scheduleKind = "monthly";
      break;
    case "custom":
      scheduleKind = form.customUnit === "hours" ? "interval_hours" : "every_days";
      intervalValue = Number(form.customValue) || null;
      break;
  }
  const isWeekly = form.repeat === "weekly" || form.repeat === "biweekly";
  const repeating = form.repeat !== "once";
  const messages = form.messages.map((m) => m.trim()).filter(Boolean);
  return {
    name: form.name,
    messageText: messages[0] ?? "",
    messages,
    sendToGroup: form.sendToGroup,
    groupJid: form.sendToGroup ? form.groupJid : null,
    groupName: form.sendToGroup ? form.groupName : null,
    sendToPrivate: form.sendToPrivate,
    privatePhone: form.sendToPrivate ? form.privatePhone : null,
    privateName: form.sendToPrivate ? form.privateName : null,
    mentions: form.sendToGroup ? form.mentions : [],
    mentionAll: form.sendToGroup && form.mentionAll,
    scheduleKind,
    intervalValue,
    weekdays: isWeekly ? form.weekdays : null,
    startAt: brasiliaInputToIso(form.startAt),
    endsAt: repeating && form.endMode === "date" ? brasiliaInputToIso(form.endsAt) : null,
    maxRuns: repeating && form.endMode === "count" && form.maxRuns ? Number(form.maxRuns) : null,
  };
}

export default function AvisosPage() {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/avisos", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao carregar avisos");
      setNotices(data.notices as Notice[]);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Erro ao carregar avisos");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setEditingId(null);
    const start = new Date(Date.now() + 10 * 60000).toISOString();
    setForm({ ...EMPTY_FORM, startAt: isoToBrasiliaInput(start) });
    setDialogOpen(true);
  }

  function openEdit(n: Notice) {
    setEditingId(n.id);
    setForm(noticeToForm(n));
    setDialogOpen(true);
  }

  // Duplicar abre o formulário de criação com os mesmos dados; o início vai para 10 min à frente.
  function openDuplicate(n: Notice) {
    setEditingId(null);
    const start = new Date(Date.now() + 10 * 60000).toISOString();
    setForm({ ...noticeToForm(n), name: `${n.name} (cópia)`, startAt: isoToBrasiliaInput(start), endMode: "never", endsAt: "", maxRuns: "" });
    setDialogOpen(true);
  }

  async function deleteNotice(n: Notice) {
    setBusyId(n.id);
    try {
      const res = await fetch(`/api/avisos/${n.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Não foi possível excluir o aviso");
      toast.success("Aviso excluído");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível excluir o aviso");
    } finally {
      setBusyId(null);
    }
  }

  async function changeStatus(n: Notice, status: "active" | "paused" | "cancelled") {
    setBusyId(n.id);
    try {
      const res = await fetch(`/api/avisos/${n.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Não foi possível atualizar");
      toast.success(status === "paused" ? "Aviso pausado" : status === "active" ? "Aviso reativado" : "Aviso cancelado");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível atualizar");
    } finally {
      setBusyId(null);
    }
  }

  const [pending, setPending] = useState<{ kind: "delete" | "cancel"; notice: Notice } | null>(null);

  async function confirmPending() {
    if (!pending) return;
    const { kind, notice } = pending;
    setPending(null);
    if (kind === "delete") await deleteNotice(notice);
    else await changeStatus(notice, "cancelled");
  }

  const activeCount = notices?.filter((n) => n.status === "active").length ?? 0;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="page-title">Avisos</h1>
          <p className="text-sm text-muted-foreground">
            Lembretes enviados pelo WhatsApp da conta para grupos e contatos.
            {notices && notices.length > 0 && ` ${activeCount} ativo(s).`}
          </p>
        </div>
        <Button onClick={openNew} size="lg">
          <Plus className="size-4" />
          Novo aviso
        </Button>
      </div>

      {loadError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {loadError}
        </div>
      )}

      {notices === null && !loadError && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando avisos...
        </div>
      )}

      {notices && notices.length === 0 && (
        <button
          type="button"
          onClick={openNew}
          className="flex w-full flex-col items-center gap-3 rounded-2xl border border-dashed p-12 text-center text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-muted">
            <CalendarClock className="size-6" />
          </span>
          <span className="font-medium text-foreground">Nenhum aviso agendado</span>
          <span>Crie o primeiro lembrete para um grupo ou para um contato.</span>
        </button>
      )}

      <div className="space-y-3">
        {notices?.map((n) => (
          <article key={n.id} className="rounded-2xl border border-transparent bg-card p-5 transition-shadow hover:shadow-md">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-base font-semibold">{n.name}</h2>
                  <Badge variant={n.status === "active" ? "default" : "secondary"}>{STATUS_LABEL[n.status]}</Badge>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {n.send_to_group && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1">
                      <Users className="size-3" /> {n.group_name ?? "Grupo"}
                    </span>
                  )}
                  {n.send_to_private && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1">
                      <Send className="size-3" /> {n.private_name ?? n.private_phone}
                    </span>
                  )}
                </div>
                <p className="flex items-center gap-1.5 text-sm">
                  <Repeat className="size-3.5 text-muted-foreground" /> {describeSchedule(n)}
                </p>
                {n.status === "active" && (
                  <p className="flex items-center gap-1.5 text-sm font-medium text-primary">
                    <Clock className="size-3.5" /> Próximo envio: {formatBrasilia(n.next_run_at)}
                  </p>
                )}
                {(n.message_texts?.length ?? 0) > 1 && (
                  <p className="text-xs font-medium text-primary">
                    {n.message_texts?.length} mensagens: uma é sorteada a cada envio
                  </p>
                )}
                <p className="line-clamp-2 whitespace-pre-line text-sm text-muted-foreground">{n.message_text}</p>
                {n.mention_all && (
                  <p className="text-xs text-muted-foreground">Marca todos do grupo</p>
                )}
                {n.mentions?.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Marca {n.mentions.length} pessoa(s): {n.mentions.map((m) => m.name).join(", ")}
                  </p>
                )}
                {n.last_error && <p className="text-xs text-destructive">Último erro: {n.last_error}</p>}
                <p className="text-xs text-muted-foreground">Envios realizados: {n.run_count}</p>
              </div>
              <div className="flex max-w-full flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => openEdit(n)} disabled={busyId === n.id}>
                  <Pencil className="size-4" /> Editar
                </Button>
                {n.status === "active" && (
                  <Button size="sm" variant="outline" onClick={() => changeStatus(n, "paused")} disabled={busyId === n.id}>
                    <Pause className="size-4" /> Pausar
                  </Button>
                )}
                {n.status === "paused" && (
                  <Button size="sm" variant="outline" onClick={() => changeStatus(n, "active")} disabled={busyId === n.id}>
                    <Play className="size-4" /> Retomar
                  </Button>
                )}
                {(n.status === "active" || n.status === "paused") && (
                  <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "cancel", notice: n })} disabled={busyId === n.id}>
                    <X className="size-4" /> Cancelar
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => openDuplicate(n)} disabled={busyId === n.id}>
                  <Copy className="size-4" /> Duplicar
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setPending({ kind: "delete", notice: n })} disabled={busyId === n.id}>
                  <Trash2 className="size-4" /> Excluir
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(next) => {
          if (!next) setPending(null);
        }}
        title={pending?.kind === "delete" ? "Excluir aviso?" : "Cancelar aviso?"}
        description={
          pending?.kind === "delete"
            ? `"${pending.notice.name}" será excluído e o histórico de envios também será apagado. Não dá para desfazer.`
            : `"${pending?.notice.name ?? ""}" não será mais enviado. Você pode criar outro aviso depois.`
        }
        confirmLabel={pending?.kind === "delete" ? "Excluir" : "Cancelar aviso"}
        destructive
        onConfirm={confirmPending}
      />

      <NoticeDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editingId={editingId}
        form={form}
        setForm={setForm}
        saving={saving}
        setSaving={setSaving}
        onSaved={async () => {
          setDialogOpen(false);
          await load();
        }}
      />
    </div>
  );
}

function SectionTitle({ n, title, hint }: { n: number; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
        {n}
      </span>
      <div>
        <h3 className="text-sm font-semibold leading-6">{title}</h3>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

function ToggleCard({
  checked,
  onChange,
  icon: Icon,
  title,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  icon: typeof Send;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "flex items-center gap-3 rounded-xl border p-3 text-left transition-colors",
        checked ? "border-primary bg-primary/5" : "hover:bg-muted/50",
      )}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg",
          checked ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full border",
          checked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40",
        )}
      >
        {checked && <Check className="size-3" />}
      </span>
    </button>
  );
}

interface NoticeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingId: string | null;
  form: FormState;
  setForm: Dispatch<SetStateAction<FormState>>;
  saving: boolean;
  setSaving: (v: boolean) => void;
  onSaved: () => Promise<void>;
}

function NoticeDialog({ open, onOpenChange, editingId, form, setForm, saving, setSaving, onSaved }: NoticeDialogProps) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [participants, setParticipants] = useState<Participant[] | null>(null);
  const [participantsError, setParticipantsError] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualName, setManualName] = useState("");

  const loadGroups = useCallback(async () => {
    setGroupsError(null);
    try {
      const res = await fetch("/api/avisos/grupos", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao listar grupos");
      setGroups(data.groups as Group[]);
    } catch (err) {
      setGroupsError(err instanceof Error ? err.message : "Erro ao listar grupos");
    }
  }, []);

  useEffect(() => {
    if (open && form.sendToGroup && groups === null && !groupsError) {
      loadGroups();
    }
  }, [open, form.sendToGroup, groups, groupsError, loadGroups]);

  // Participantes do grupo escolhido.
  useEffect(() => {
    if (!open || !form.sendToGroup || !form.groupJid) {
      setParticipants(null);
      return;
    }
    let cancelled = false;
    setParticipants(null);
    setParticipantsError(null);
    (async () => {
      try {
        const res = await fetch(`/api/avisos/grupos/participantes?jid=${encodeURIComponent(form.groupJid)}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Erro ao carregar participantes");
        if (!cancelled) setParticipants(data.participants as Participant[]);
      } catch (err) {
        if (!cancelled) setParticipantsError(err instanceof Error ? err.message : "Erro ao carregar participantes");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, form.sendToGroup, form.groupJid]);

  const filteredParticipants = useMemo(() => {
    if (!participants) return [];
    const q = memberSearch.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    if (!q) return participants;
    return participants.filter((p) => p.name.toLowerCase().includes(q) || (digits !== "" && p.phone.includes(digits)));
  }, [participants, memberSearch]);

  const summary = useMemo(() => {
    const parts: string[] = [];
    if (form.sendToGroup && form.groupName) parts.push(`Grupo "${form.groupName}"`);
    if (form.sendToPrivate && form.privatePhone) parts.push(`privado ${form.privateName || form.privatePhone}`);
    const destinos = parts.length ? parts.join(" e ") : "destino não escolhido";
    const quando = repeatDescription(form);
    const fim =
      form.repeat === "once" || form.endMode === "never"
        ? ""
        : form.endMode === "date" && form.endsAt
          ? ` até ${formatBrasilia(brasiliaInputToIso(form.endsAt))}`
          : form.endMode === "count" && form.maxRuns
            ? ` por ${form.maxRuns} envio(s)`
            : "";
    return { destinos, quando: `${quando}${fim}` };
  }, [form]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function toggleWeekday(day: number) {
    setForm((f) => ({
      ...f,
      weekdays: f.weekdays.includes(day) ? f.weekdays.filter((d) => d !== day) : [...f.weekdays, day].sort(),
    }));
  }

  function toggleMention(p: Mention) {
    setForm((f) => {
      const exists = f.mentions.some((m) => m.phone === p.phone);
      return {
        ...f,
        mentions: exists ? f.mentions.filter((m) => m.phone !== p.phone) : [...f.mentions, p],
      };
    });
  }

  function addManualMention() {
    const phone = manualPhone.replace(/\D/g, "");
    if (phone.length < 10 || phone.length > 15) {
      toast.error("Informe o telefone com DDI e DDD (ex.: 5571999999999).");
      return;
    }
    if (form.mentions.some((m) => m.phone === phone)) {
      toast.error("Essa pessoa já está marcada.");
      return;
    }
    setForm((f) => ({ ...f, mentions: [...f.mentions, { phone, name: manualName.trim() || phone }] }));
    setManualPhone("");
    setManualName("");
  }

  async function save() {
    setSaving(true);
    try {
      const res = await fetch(editingId ? `/api/avisos/${editingId}` : "/api/avisos", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formToPayload(form)),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Não foi possível salvar o aviso");
      toast.success(editingId ? "Aviso atualizado" : "Aviso agendado");
      await onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar o aviso");
    } finally {
      setSaving(false);
    }
  }

  const isWeekly = form.repeat === "weekly" || form.repeat === "biweekly";
  const repeating = form.repeat !== "once";
  const inputClass = "w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const startLabel = form.repeat === "once" ? "Data e hora do envio" : "Primeiro envio";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="text-lg">{editingId ? "Editar aviso" : "Novo aviso"}</DialogTitle>
          <DialogDescription>Defina o que enviar, para quem e quando.</DialogDescription>
        </DialogHeader>

        <div className="space-y-7 px-6 py-5">
          {/* 1. Mensagem */}
          <section className="space-y-3">
            <SectionTitle n={1} title="Mensagem" hint="Como o aviso aparece para quem recebe" />
            <div className="space-y-3 pl-9">
              <Input
                aria-label="Nome interno"
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="Nome interno, ex.: Cobrança semanal"
                maxLength={120}
              />
              {form.messages.map((text, index) => (
                <div key={index} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs text-muted-foreground">
                      {form.messages.length > 1 ? `Mensagem ${index + 1}` : "Mensagem"}
                    </Label>
                    {form.messages.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remover mensagem ${index + 1}`}
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          set("messages", form.messages.filter((_, i) => i !== index))
                        }
                      >
                        <Trash2 className="size-3.5" /> Remover
                      </button>
                    )}
                  </div>
                  <Textarea
                    aria-label={`Texto da mensagem ${index + 1}`}
                    rows={3}
                    value={text}
                    onChange={(e) =>
                      set(
                        "messages",
                        form.messages.map((m, i) => (i === index ? e.target.value : m)),
                      )
                    }
                    maxLength={4000}
                    placeholder="Escreva o aviso que será enviado"
                  />
                  <p className="text-right text-xs text-muted-foreground">{text.length}/4000</p>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={form.messages.length >= 20}
                  onClick={() => set("messages", [...form.messages, ""])}
                >
                  <Plus className="size-4" /> Adicionar outra mensagem
                </Button>
                {form.messages.length > 1 && (
                  <p className="text-xs text-muted-foreground">
                    Uma das {form.messages.length} mensagens é sorteada a cada envio.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* 2. Destino */}
          <section className="space-y-3">
            <SectionTitle n={2} title="Para onde enviar" hint="Escolha um ou os dois destinos" />
            <div className="grid grid-cols-1 gap-2 pl-9 sm:grid-cols-2">
              <ToggleCard
                checked={form.sendToGroup}
                onChange={(v) => set("sendToGroup", v)}
                icon={Users}
                title="Grupo"
                hint="Envia para um grupo da conexão"
              />
              <ToggleCard
                checked={form.sendToPrivate}
                onChange={(v) => set("sendToPrivate", v)}
                icon={Send}
                title="Privado"
                hint="Envia para um contato"
              />
            </div>

            {form.sendToGroup && (
              <div className="space-y-3 pl-9">
                {groupsError ? (
                  <div className="space-y-2 text-sm text-destructive">
                    <p>{groupsError}</p>
                    <Button size="sm" variant="outline" onClick={loadGroups}>Tentar de novo</Button>
                  </div>
                ) : groups === null ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Buscando grupos da conexão...
                  </p>
                ) : groups.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nenhum grupo encontrado. Confira se o WhatsApp está conectado em Configurações.
                  </p>
                ) : (
                  <select
                    aria-label="Grupo"
                    className={inputClass}
                    value={form.groupJid}
                    onChange={(e) => {
                      const g = groups.find((x) => x.jid === e.target.value);
                      setForm((f) => ({ ...f, groupJid: e.target.value, groupName: g?.name ?? "", mentions: [] }));
                    }}
                  >
                    <option value="">Escolha um grupo</option>
                    {groups.map((g) => (
                      <option key={g.jid} value={g.jid}>
                        {g.name}
                        {g.participantCount ? ` (${g.participantCount})` : ""}
                      </option>
                    ))}
                  </select>
                )}

                {form.groupJid && (
                  <div className="space-y-3 rounded-xl border bg-muted p-3">
                    <div className="flex items-center justify-between">
                      <p className="flex items-center gap-1.5 text-sm font-medium">
                        <Users className="size-4" /> Marcar participantes
                      </p>
                      <span className="text-xs text-muted-foreground">{form.mentions.length} marcado(s)</span>
                    </div>
                    {participantsError && <p className="text-sm text-destructive">{participantsError}</p>}
                    {!participants && !participantsError && (
                      <p className="text-sm text-muted-foreground">Carregando participantes...</p>
                    )}
                    {participants && (
                      <>
                        <label className="flex items-center gap-2 rounded-lg bg-background px-2 py-1.5 text-sm">
                          <input
                            type="checkbox"
                            checked={form.mentionAll}
                            onChange={(e) => set("mentionAll", e.target.checked)}
                          />
                          <span className="font-medium">Marcar todos do grupo</span>
                          <span className="text-xs text-muted-foreground">({participants.length} participantes)</span>
                        </label>
                        <Input
                          placeholder="Buscar pelo nome ou número"
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                        />
                        <div className="grid max-h-44 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                          {filteredParticipants.map((p) => {
                            const checked = form.mentions.some((m) => m.phone === p.phone);
                            return (
                              <button
                                key={p.jid}
                                type="button"
                                role="checkbox"
                                aria-checked={checked}
                                onClick={() => toggleMention({ phone: p.phone, name: p.name })}
                                className={cn(
                                  "flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors",
                                  checked ? "bg-primary/10" : "hover:bg-background",
                                )}
                              >
                                <span
                                  className={cn(
                                    "flex size-4 shrink-0 items-center justify-center rounded-sm border",
                                    checked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40",
                                  )}
                                >
                                  {checked && <Check className="size-3" />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate">{p.name}</span>
                                  <span className="block truncate text-xs text-muted-foreground">+{p.phone}</span>
                                </span>
                                {p.isAdmin && <span className="text-[11px] uppercase text-muted-foreground">admin</span>}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                    <details className="text-xs">
                      <summary className="cursor-pointer text-muted-foreground">Marcar alguém que não aparece na lista</summary>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                        <Input placeholder="Telefone com DDI" value={manualPhone} onChange={(e) => setManualPhone(e.target.value)} />
                        <Input placeholder="Nome (opcional)" value={manualName} onChange={(e) => setManualName(e.target.value)} />
                        <Button type="button" variant="outline" onClick={addManualMention}>Adicionar</Button>
                      </div>
                    </details>
                    {form.mentions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {form.mentions.map((m) => (
                          <span key={m.phone} className="inline-flex items-center gap-1 rounded-full bg-background px-2.5 py-1 text-xs shadow-sm">
                            {m.name}
                            <button type="button" aria-label={`Remover ${m.name}`} onClick={() => toggleMention(m)}>
                              <X className="size-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">As pessoas marcadas aparecem no início da mensagem, como @menção.</p>
                  </div>
                )}
              </div>
            )}

            {form.sendToPrivate && (
              <div className="grid grid-cols-1 gap-2 pl-9 sm:grid-cols-2">
                <Input
                  aria-label="Telefone do contato"
                  placeholder="Telefone com DDI (ex.: 5571999999999)"
                  value={form.privatePhone}
                  onChange={(e) => set("privatePhone", e.target.value)}
                />
                <Input
                  aria-label="Nome do contato"
                  placeholder="Nome (opcional)"
                  value={form.privateName}
                  onChange={(e) => set("privateName", e.target.value)}
                />
              </div>
            )}
          </section>

          {/* 3. Repetição */}
          <section className="space-y-3">
            <SectionTitle n={3} title="Repetição" hint="Com que frequência o aviso se repete" />
            <div className="grid grid-cols-2 gap-2 pl-9 sm:grid-cols-3">
              {REPEAT_OPTIONS.map((opt) => {
                const active = form.repeat === opt.value;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => set("repeat", opt.value)}
                    className={cn(
                      "flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-colors",
                      active ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50",
                    )}
                  >
                    <Icon className={cn("size-4", active ? "text-primary" : "text-muted-foreground")} />
                    <span className="text-sm font-medium">{opt.label}</span>
                    <span className="text-xs leading-tight text-muted-foreground">{opt.hint}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-4 pl-9">
              {form.repeat === "weekly" && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>Repetir a cada</span>
                  <Input
                    aria-label="Número de semanas"
                    type="number"
                    min={1}
                    max={52}
                    value={form.weeks}
                    onChange={(e) => set("weeks", e.target.value)}
                    className="h-8 w-20"
                  />
                  <span>semana(s)</span>
                </div>
              )}

              {isWeekly && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">Dias da semana</Label>
                    <div className="flex gap-1 text-xs">
                      <button type="button" className="rounded-md px-2 py-1 hover:bg-muted" onClick={() => set("weekdays", [1, 2, 3, 4, 5])}>
                        Dias úteis
                      </button>
                      <button type="button" className="rounded-md px-2 py-1 hover:bg-muted" onClick={() => set("weekdays", [0, 1, 2, 3, 4, 5, 6])}>
                        Todos
                      </button>
                      <button type="button" className="rounded-md px-2 py-1 hover:bg-muted" onClick={() => set("weekdays", [])}>
                        Limpar
                      </button>
                    </div>
                  </div>
                  <div role="group" aria-label="Dias da semana" className="grid grid-cols-7 gap-1.5">
                    {WEEKDAY_SHORT.map((label, day) => {
                      const on = form.weekdays.includes(day);
                      return (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={on}
                          aria-label={WEEKDAY_LONG[day]}
                          onClick={() => toggleWeekday(day)}
                          className={cn(
                            "rounded-lg border py-2 text-sm font-medium transition-colors",
                            on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {form.weekdays.length === 0 && (
                    <p className="text-xs text-destructive">Escolha pelo menos um dia.</p>
                  )}
                </div>
              )}

              {form.repeat === "custom" && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>A cada</span>
                  <Input
                    aria-label="Intervalo"
                    type="number"
                    min={1}
                    value={form.customValue}
                    onChange={(e) => set("customValue", e.target.value)}
                    className="h-8 w-24"
                  />
                  <select
                    aria-label="Unidade"
                    className="h-8 rounded-lg border px-2 text-sm border-transparent bg-field focus-visible:ring-2 focus-visible:ring-ring"
                    value={form.customUnit}
                    onChange={(e) => set("customUnit", e.target.value as "hours" | "days")}
                  >
                    <option value="hours">horas</option>
                    <option value="days">dias</option>
                  </select>
                </div>
              )}

              {form.repeat === "monthly" && (
                <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                  {dayOf(form.startAt)
                    ? `Enviado todo dia ${dayOf(form.startAt)} de cada mês. Em meses mais curtos, usa o último dia.`
                    : "Escolha a data do primeiro envio: o dia dela vira o dia de todo mês."}
                </p>
              )}

              {/* Início */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="aviso-start" className="text-sm">{startLabel}</Label>
                  <Input id="aviso-start" type="datetime-local" value={form.startAt} onChange={(e) => set("startAt", e.target.value)} />
                  <p className="text-xs text-muted-foreground">Horário de Brasília</p>
                </div>
              </div>

              {/* Fim da série */}
              {repeating && (
                <div className="space-y-2">
                  <Label className="text-sm">Quando parar</Label>
                  <div className="inline-flex rounded-lg bg-muted p-1 text-xs">
                    {(
                      [
                        ["never", "Nunca"],
                        ["date", "Em uma data"],
                        ["count", "Após N envios"],
                      ] as Array<[EndMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={form.endMode === mode}
                        onClick={() => set("endMode", mode)}
                        className={cn(
                          "rounded-md px-3 py-1.5 font-medium transition-colors",
                          form.endMode === mode ? "bg-background shadow-sm" : "text-muted-foreground",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {form.endMode === "date" && (
                    <Input aria-label="Data de término" type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
                  )}
                  {form.endMode === "count" && (
                    <div className="flex items-center gap-2 text-sm">
                      <Input
                        aria-label="Número de envios"
                        type="number"
                        min={1}
                        value={form.maxRuns}
                        onChange={(e) => set("maxRuns", e.target.value)}
                        className="h-9 w-28"
                      />
                      <span className="text-muted-foreground">envios no total</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Resumo */}
          <section className="rounded-xl border-2 border-dashed bg-muted p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Resumo</p>
            <p className="mt-1 text-sm">
              <span className="font-medium">{summary.quando}</span>
              {" → "}
              <span>{summary.destinos}</span>
            </p>
          </section>
        </div>

        <DialogFooter className="mx-0 mb-0 border-t px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving} size="lg">
            {saving && <Loader2 className="size-4 animate-spin" />}
            {editingId ? "Salvar alterações" : "Agendar aviso"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
