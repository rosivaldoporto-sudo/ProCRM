"use client";

import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import { CalendarClock, Loader2, Pause, Pencil, Play, Plus, Users, X } from "lucide-react";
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

// ============================================================
// Avisos agendados: lembretes enviados pelo WhatsApp da conta para um
// grupo, para um contato no privado, ou para os dois. Horários são de
// Brasília (UTC-3, sem horário de verão desde 2019).
// ============================================================

const TZ_OFFSET_MS = 3 * 60 * 60 * 1000;

type ScheduleKind = "once" | "daily" | "interval_hours" | "every_days";

interface Mention {
  phone: string;
  name: string;
}

interface Notice {
  id: string;
  name: string;
  message_text: string;
  send_to_group: boolean;
  group_jid: string | null;
  group_name: string | null;
  send_to_private: boolean;
  private_phone: string | null;
  private_name: string | null;
  mentions: Mention[];
  schedule_kind: ScheduleKind;
  interval_value: number | null;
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
  messageText: string;
  sendToGroup: boolean;
  groupJid: string;
  groupName: string;
  sendToPrivate: boolean;
  privatePhone: string;
  privateName: string;
  mentions: Mention[];
  scheduleKind: ScheduleKind;
  intervalValue: string;
  startAt: string; // datetime-local, horário de Brasília
  endsAt: string;
  maxRuns: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  messageText: "",
  sendToGroup: true,
  groupJid: "",
  groupName: "",
  sendToPrivate: false,
  privatePhone: "",
  privateName: "",
  mentions: [],
  scheduleKind: "once",
  intervalValue: "1",
  startAt: "",
  endsAt: "",
  maxRuns: "",
};

const KIND_LABEL: Record<ScheduleKind, string> = {
  once: "Uma única vez",
  daily: "Todos os dias",
  interval_hours: "A cada X horas",
  every_days: "A cada X dias",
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

function describeSchedule(n: Notice): string {
  switch (n.schedule_kind) {
    case "once":
      return `Uma vez em ${formatBrasilia(n.start_at)}`;
    case "daily":
      return `Todo dia, a partir de ${formatBrasilia(n.start_at)}`;
    case "interval_hours":
      return `A cada ${n.interval_value} hora(s), a partir de ${formatBrasilia(n.start_at)}`;
    case "every_days":
      return n.interval_value === 2
        ? `Dias alternados, a partir de ${formatBrasilia(n.start_at)}`
        : `A cada ${n.interval_value} dia(s), a partir de ${formatBrasilia(n.start_at)}`;
  }
}

function noticeToForm(n: Notice): FormState {
  return {
    name: n.name,
    messageText: n.message_text,
    sendToGroup: n.send_to_group,
    groupJid: n.group_jid ?? "",
    groupName: n.group_name ?? "",
    sendToPrivate: n.send_to_private,
    privatePhone: n.private_phone ?? "",
    privateName: n.private_name ?? "",
    mentions: n.mentions ?? [],
    scheduleKind: n.schedule_kind,
    intervalValue: n.interval_value ? String(n.interval_value) : "1",
    startAt: isoToBrasiliaInput(n.start_at),
    endsAt: isoToBrasiliaInput(n.ends_at),
    maxRuns: n.max_runs ? String(n.max_runs) : "",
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
    setForm({ ...EMPTY_FORM, startAt: isoToBrasiliaInput(new Date(Date.now() + 10 * 60000).toISOString()) });
    setDialogOpen(true);
  }

  function openEdit(n: Notice) {
    setEditingId(n.id);
    setForm(noticeToForm(n));
    setDialogOpen(true);
  }

  async function changeStatus(n: Notice, status: "active" | "paused" | "cancelled") {
    if (status === "cancelled" && !window.confirm(`Cancelar o aviso "${n.name}"? Ele não será mais enviado.`)) {
      return;
    }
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

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Avisos</h1>
          <p className="text-sm text-muted-foreground">
            Lembretes enviados pelo WhatsApp da conta para grupos e contatos, no horário que você escolher.
          </p>
        </div>
        <Button onClick={openNew}>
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
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          <CalendarClock className="size-8" />
          Nenhum aviso agendado ainda.
        </div>
      )}

      <div className="space-y-3">
        {notices?.map((n) => (
          <div key={n.id} className="rounded-xl border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate font-medium">{n.name}</h2>
                  <Badge variant={n.status === "active" ? "default" : "secondary"}>
                    {STATUS_LABEL[n.status]}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    n.send_to_group && `Grupo: ${n.group_name ?? n.group_jid}`,
                    n.send_to_private && `Privado: ${n.private_name ?? n.private_phone}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="text-sm">{describeSchedule(n)}</p>
                {n.status === "active" && (
                  <p className="text-xs text-muted-foreground">Próximo envio: {formatBrasilia(n.next_run_at)}</p>
                )}
                <p className="line-clamp-2 whitespace-pre-line text-sm text-muted-foreground">{n.message_text}</p>
                {n.mentions?.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Marca {n.mentions.length} pessoa(s): {n.mentions.map((m) => m.name).join(", ")}
                  </p>
                )}
                {n.last_error && (
                  <p className="text-xs text-destructive">Último erro: {n.last_error}</p>
                )}
                <p className="text-xs text-muted-foreground">Envios realizados: {n.run_count}</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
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
                  <Button size="sm" variant="ghost" onClick={() => changeStatus(n, "cancelled")} disabled={busyId === n.id}>
                    <X className="size-4" /> Cancelar
                  </Button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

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

  // Participantes sempre do grupo escolhido.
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

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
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
      const payload = {
        name: form.name,
        messageText: form.messageText,
        sendToGroup: form.sendToGroup,
        groupJid: form.sendToGroup ? form.groupJid : null,
        groupName: form.sendToGroup ? form.groupName : null,
        sendToPrivate: form.sendToPrivate,
        privatePhone: form.sendToPrivate ? form.privatePhone : null,
        privateName: form.sendToPrivate ? form.privateName : null,
        mentions: form.sendToGroup ? form.mentions : [],
        scheduleKind: form.scheduleKind,
        intervalValue: form.scheduleKind === "interval_hours" || form.scheduleKind === "every_days"
          ? Number(form.intervalValue)
          : null,
        startAt: brasiliaInputToIso(form.startAt),
        endsAt: brasiliaInputToIso(form.endsAt),
        maxRuns: form.maxRuns ? Number(form.maxRuns) : null,
      };
      const res = await fetch(editingId ? `/api/avisos/${editingId}` : "/api/avisos", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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

  const inputClass = "w-full rounded-md border bg-background px-3 py-2 text-sm";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editingId ? "Editar aviso" : "Novo aviso"}</DialogTitle>
          <DialogDescription>Escolha o destino, a mensagem e quando ela deve ser enviada.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="aviso-name">Nome interno</Label>
            <Input
              id="aviso-name"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Ex.: Lembrete de pagamento"
              maxLength={120}
            />
          </div>

          <fieldset className="space-y-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Destino</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.sendToGroup} onChange={(e) => set("sendToGroup", e.target.checked)} />
              Enviar para um grupo
            </label>
            {form.sendToGroup && (
              <div className="space-y-2 pl-6">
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
                  <div className="space-y-2 rounded-md border p-2">
                    <p className="flex items-center gap-1.5 text-sm font-medium">
                      <Users className="size-4" /> Marcar participantes ({form.mentions.length})
                    </p>
                    {participantsError && <p className="text-sm text-destructive">{participantsError}</p>}
                    {!participants && !participantsError && (
                      <p className="text-sm text-muted-foreground">Carregando participantes...</p>
                    )}
                    {participants && (
                      <>
                        <Input
                          placeholder="Buscar participante"
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                        />
                        <div className="max-h-40 space-y-1 overflow-y-auto">
                          {filteredParticipants.map((p) => (
                            <label key={p.jid} className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={form.mentions.some((m) => m.phone === p.phone)}
                                onChange={() => toggleMention({ phone: p.phone, name: p.name })}
                              />
                              <span>{p.name}</span>
                              {p.isAdmin && <span className="text-xs text-muted-foreground">(admin)</span>}
                              <span className="text-xs text-muted-foreground">{p.phone}</span>
                            </label>
                          ))}
                        </div>
                      </>
                    )}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <Input placeholder="Telefone com DDI" value={manualPhone} onChange={(e) => setManualPhone(e.target.value)} />
                      <Input placeholder="Nome (opcional)" value={manualName} onChange={(e) => setManualName(e.target.value)} />
                      <Button type="button" variant="outline" onClick={addManualMention}>Adicionar</Button>
                    </div>
                    {form.mentions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {form.mentions.map((m) => (
                          <span key={m.phone} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                            {m.name}
                            <button type="button" aria-label={`Remover ${m.name}`} onClick={() => toggleMention(m)}>
                              <X className="size-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      As pessoas marcadas aparecem no início da mensagem, como @menção no WhatsApp.
                    </p>
                  </div>
                )}
              </div>
            )}

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.sendToPrivate} onChange={(e) => set("sendToPrivate", e.target.checked)} />
              Enviar no privado de uma pessoa
            </label>
            {form.sendToPrivate && (
              <div className="grid grid-cols-1 gap-2 pl-6 sm:grid-cols-2">
                <Input placeholder="Telefone com DDI (ex.: 5571999999999)" value={form.privatePhone} onChange={(e) => set("privatePhone", e.target.value)} />
                <Input placeholder="Nome (opcional)" value={form.privateName} onChange={(e) => set("privateName", e.target.value)} />
              </div>
            )}
          </fieldset>

          <div className="space-y-1.5">
            <Label htmlFor="aviso-text">Mensagem</Label>
            <Textarea
              id="aviso-text"
              rows={5}
              value={form.messageText}
              onChange={(e) => set("messageText", e.target.value)}
              maxLength={4000}
              placeholder="Escreva o aviso que será enviado"
            />
            <p className="text-right text-xs text-muted-foreground">{form.messageText.length}/4000</p>
          </div>

          <fieldset className="space-y-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Quando enviar</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="aviso-kind">Repetição</Label>
                <select
                  id="aviso-kind"
                  className={inputClass}
                  value={form.scheduleKind}
                  onChange={(e) => set("scheduleKind", e.target.value as ScheduleKind)}
                >
                  {(Object.keys(KIND_LABEL) as ScheduleKind[]).map((k) => (
                    <option key={k} value={k}>{KIND_LABEL[k]}</option>
                  ))}
                </select>
              </div>
              {(form.scheduleKind === "interval_hours" || form.scheduleKind === "every_days") && (
                <div className="space-y-1.5">
                  <Label htmlFor="aviso-interval">
                    {form.scheduleKind === "interval_hours" ? "Intervalo (horas)" : "Intervalo (dias)"}
                  </Label>
                  <Input
                    id="aviso-interval"
                    type="number"
                    min={1}
                    value={form.intervalValue}
                    onChange={(e) => set("intervalValue", e.target.value)}
                  />
                  {form.scheduleKind === "every_days" && (
                    <p className="text-xs text-muted-foreground">Use 2 para dias alternados.</p>
                  )}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="aviso-start">{form.scheduleKind === "once" ? "Data e hora do envio" : "Primeiro envio"}</Label>
                <Input id="aviso-start" type="datetime-local" value={form.startAt} onChange={(e) => set("startAt", e.target.value)} />
                <p className="text-xs text-muted-foreground">Horário de Brasília.</p>
              </div>
              {form.scheduleKind !== "once" && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="aviso-ends">Terminar em (opcional)</Label>
                    <Input id="aviso-ends" type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="aviso-max">Número máximo de envios (opcional)</Label>
                    <Input id="aviso-max" type="number" min={1} value={form.maxRuns} onChange={(e) => set("maxRuns", e.target.value)} />
                  </div>
                </>
              )}
            </div>
          </fieldset>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {editingId ? "Salvar alterações" : "Agendar aviso"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
