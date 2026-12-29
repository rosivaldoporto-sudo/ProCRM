import type { SupabaseClient } from '@supabase/supabase-js'
import { getBroadcastStatus } from '@/lib/broadcast-status'
import { buildDays } from './analise'
import { daysAgoStart, lastNDayKeys, localDayKey, startOfLocalDay } from './date-utils'
import { fetchPages } from './pages'
import type { ActivityItem, FunnelData, MetricsBundle, PeriodData } from './types'

// ------------------------------------------------------------
// All client-side aggregation. RLS scopes every query to the
// signed-in user automatically, so we never pass user_id explicitly
// here. Consultas que podem passar de 1.000 linhas usam `fetchPages`.
// ------------------------------------------------------------

type DB = SupabaseClient

// --- 1. Metric cards ---------------------------------------------------

export async function loadMetrics(db: DB): Promise<MetricsBundle> {
  const todayStart = startOfLocalDay().toISOString()
  const yesterdayStart = daysAgoStart(1).toISOString()

  const [
    openConvCur,
    newConvToday,
    newConvYesterday,
    newContactsToday,
    newContactsYesterday,
    messagesToday,
    messagesYesterday,
  ] = await Promise.all([
    db.from('conversations').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    db
      .from('conversations')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'open')
      .gte('created_at', todayStart),
    db
      .from('conversations')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'open')
      .gte('created_at', yesterdayStart)
      .lt('created_at', todayStart),
    db.from('contacts').select('id', { count: 'exact', head: true }).gte('created_at', todayStart),
    db
      .from('contacts')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', yesterdayStart)
      .lt('created_at', todayStart),
    db
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('sender_type', 'agent')
      .gte('created_at', todayStart),
    db
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('sender_type', 'agent')
      .gte('created_at', yesterdayStart)
      .lt('created_at', todayStart),
  ])

  return {
    activeConversations: {
      current: openConvCur.count ?? 0,
      // "vs yesterday" on a current-state count has no clean answer
      // without snapshots — we show the delta in NEW open conversations
      // today vs yesterday. That's the business-meaningful daily signal.
      previous: (newConvToday.count ?? 0) - (newConvYesterday.count ?? 0),
    },
    newContactsToday: {
      current: newContactsToday.count ?? 0,
      previous: newContactsYesterday.count ?? 0,
    },
    messagesSentToday: {
      current: messagesToday.count ?? 0,
      previous: messagesYesterday.count ?? 0,
    },
  }
}

// --- 2. Período: mensagens e contatos -----------------------------------

/** Acima disso o período encolhe para os dias que couberem. */
const MAX_ROWS = 20_000

export async function loadPeriod(db: DB, rangeDays: number): Promise<PeriodData> {
  // O teto fixo impede que mensagens novas desloquem as páginas.
  const now = new Date()
  const until = now.toISOString()
  const start = daysAgoStart(rangeDays - 1).toISOString()
  const prevStart = daysAgoStart(rangeDays * 2 - 1).toISOString()
  // O período atual termina agora; o anterior, na mesma hora.
  const prevEndDate = new Date(now)
  prevEndDate.setDate(prevEndDate.getDate() - rangeDays)
  const prevEnd = prevEndDate.toISOString()

  const before = async (table: 'messages' | 'contacts', customer?: boolean) => {
    let q = db
      .from(table)
      .select('id', { count: 'exact', head: true })
      .gte('created_at', prevStart)
      .lt('created_at', prevEnd)
    if (customer === true) q = q.eq('sender_type', 'customer')
    if (customer === false) q = q.neq('sender_type', 'customer')
    const { count, error } = await q
    if (error) throw error
    return count ?? 0
  }

  const [msgs, contacts, previous] = await Promise.all([
    fetchPages<{ conversation_id: string; sender_type: string; created_at: string }>(
      (from, to) =>
        db
          .from('messages')
          .select('conversation_id, sender_type, created_at', { count: 'exact' })
          .gte('created_at', start)
          .lt('created_at', until)
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, to),
      MAX_ROWS,
    ),
    fetchPages<{ created_at: string }>(
      (from, to) =>
        db
          .from('contacts')
          .select('created_at', { count: 'exact' })
          .gte('created_at', start)
          .lt('created_at', until)
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, to),
      MAX_ROWS,
    ),
    Promise.all([before('messages', true), before('messages', false), before('contacts')])
      .then(([incoming, outgoing, c]) => ({ incoming, outgoing, contacts: c }))
      // Sem a comparação o painel continua útil.
      .catch(() => null),
  ])

  // Com o volume cortado, o dia mais antigo veio pela metade: sai da conta.
  let keys = lastNDayKeys(rangeDays)
  for (const part of [msgs, contacts]) {
    if (!part.truncated) continue
    const partial = localDayKey(part.rows[part.rows.length - 1].created_at)
    keys = keys.filter((k) => k > partial)
  }
  if (keys.length < 2) keys = lastNDayKeys(2)
  const truncated = msgs.truncated || contacts.truncated
  const from = new Date(`${keys[0]}T00:00:00`).getTime()

  const messages = msgs.rows
    .map((m) => ({
      conversationId: m.conversation_id,
      fromCustomer: m.sender_type === 'customer',
      at: new Date(m.created_at).getTime(),
    }))
    .filter((m) => m.at >= from)

  return {
    days: buildDays(
      keys,
      messages,
      contacts.rows.map((c) => new Date(c.created_at).getTime()),
    ),
    messages,
    previous: truncated ? null : previous,
    truncated,
  }
}

// --- 3. Funil ------------------------------------------------------------

export async function loadFunnel(db: DB): Promise<FunnelData> {
  const [pipelines, stages, deals] = await Promise.all([
    db.from('pipelines').select('id, name').order('created_at'),
    db.from('pipeline_stages').select('id, name, color, pipeline_id, position').order('position'),
    fetchPages<{ id: string; title: string; stage_id: string; value: number | null }>(
      (from, to) =>
        db
          .from('deals')
          .select('id, title, stage_id, value', { count: 'exact' })
          .eq('status', 'open')
          .order('id')
          .range(from, to),
      MAX_ROWS,
    ),
  ])
  if (pipelines.error) throw pipelines.error
  if (stages.error) throw stages.error

  return {
    pipelines: (pipelines.data ?? []) as { id: string; name: string }[],
    stages: (
      (stages.data ?? []) as {
        id: string
        name: string
        color: string | null
        pipeline_id: string
      }[]
    ).map((s) => ({
      id: s.id,
      pipelineId: s.pipeline_id,
      name: s.name,
      color: s.color || '#64748b',
    })),
    deals: deals.rows.map((d) => ({
      id: d.id,
      stageId: d.stage_id,
      title: d.title,
      value: Number(d.value) || 0,
    })),
  }
}

// --- 4. Activity feed --------------------------------------------------

export async function loadActivity(db: DB, limit = 20): Promise<ActivityItem[]> {
  // Pull ~10 from each source (plenty of headroom after merge-sort),
  // then interleave by timestamp. The individual per-table limits
  // keep the payload small; the final limit is enforced after sort.
  const [msgs, contacts, deals, broadcasts, autoLogs] = await Promise.all([
    db
      .from('messages')
      .select('id, content_text, sender_type, created_at, conversation_id, conversations(contact_id, contacts(name, phone))')
      .eq('sender_type', 'customer')
      .order('created_at', { ascending: false })
      .limit(10),
    db
      .from('contacts')
      .select('id, name, phone, created_at')
      .order('created_at', { ascending: false })
      .limit(10),
    db
      .from('deals')
      .select('id, title, updated_at, stage:pipeline_stages(name)')
      .order('updated_at', { ascending: false })
      .limit(10),
    db
      .from('broadcasts')
      .select('id, name, status, total_recipients, created_at')
      .order('created_at', { ascending: false })
      .limit(5),
    db
      .from('automation_logs')
      .select('id, trigger_event, status, created_at, automation:automations(name), contact:contacts(name, phone)')
      .order('created_at', { ascending: false })
      .limit(10),
  ])

  const items: ActivityItem[] = []

  // PostgREST returns nested selections as arrays by default, even when
  // the foreign key is 1:1. We normalise by taking [0] on each level.
  for (const m of (msgs.data ?? []) as unknown as Array<{
    id: string
    content_text: string | null
    created_at: string
    conversation_id: string
    conversations:
      | { contact_id: string | null; contacts: { name: string | null; phone: string }[] | { name: string | null; phone: string } | null }[]
      | { contact_id: string | null; contacts: { name: string | null; phone: string }[] | { name: string | null; phone: string } | null }
      | null
  }>) {
    const conv = Array.isArray(m.conversations) ? m.conversations[0] : m.conversations
    const contact = Array.isArray(conv?.contacts) ? conv?.contacts[0] : conv?.contacts
    const who = contact?.name || contact?.phone || 'Desconhecido'
    items.push({
      id: `msg-${m.id}`,
      kind: 'message',
      text: `Nova mensagem de ${who}`,
      at: m.created_at,
      href: `/conversas?c=${m.conversation_id}`,
    })
  }

  for (const c of (contacts.data ?? []) as Array<{ id: string; name: string | null; phone: string; created_at: string }>) {
    items.push({
      id: `contact-${c.id}`,
      kind: 'contact',
      text: `Novo contato: ${c.name || c.phone}`,
      at: c.created_at,
      href: '/contatos',
    })
  }

  for (const d of (deals.data ?? []) as unknown as Array<{
    id: string
    title: string
    updated_at: string
    stage: { name: string }[] | { name: string } | null
  }>) {
    const stage = Array.isArray(d.stage) ? d.stage[0] : d.stage
    items.push({
      id: `deal-${d.id}`,
      kind: 'deal',
      text: stage?.name
        ? `Negócio "${d.title}" em ${stage.name}`
        : `Negócio "${d.title}" atualizado`,
      at: d.updated_at,
      href: '/funis',
    })
  }

  for (const b of (broadcasts.data ?? []) as Array<{
    id: string
    name: string
    status: string
    total_recipients: number
    created_at: string
  }>) {
    const label =
      b.status === 'sent'
        ? `enviada para ${b.total_recipients} contatos`
        : `${getBroadcastStatus(b.status).label} (${b.total_recipients} destinatários)`
    items.push({
      id: `broadcast-${b.id}`,
      kind: 'broadcast',
      text: `Transmissão "${b.name}" ${label}`,
      at: b.created_at,
      href: '/transmissoes',
    })
  }

  for (const l of (autoLogs.data ?? []) as unknown as Array<{
    id: string
    trigger_event: string
    status: string
    created_at: string
    automation: { name: string }[] | { name: string } | null
    contact: { name: string | null; phone: string }[] | { name: string | null; phone: string } | null
  }>) {
    const automation = Array.isArray(l.automation) ? l.automation[0] : l.automation
    const contact = Array.isArray(l.contact) ? l.contact[0] : l.contact
    const who = contact?.name || contact?.phone || 'um contato'
    const autoName = automation?.name || 'Automação'
    items.push({
      id: `auto-${l.id}`,
      kind: 'automation',
      text: `Automação "${autoName}" ${l.status === 'failed' ? 'falhou para' : 'disparada para'} ${who}`,
      at: l.created_at,
    })
  }

  return items
    .sort((a, b) => (a.at > b.at ? -1 : a.at < b.at ? 1 : 0))
    .slice(0, limit)
}
