import type { SupabaseClient } from '@supabase/supabase-js'
import { sendTextMessage } from '@/lib/uazapi/uazapi-client'
import { resolveUazapiInstance } from '@/lib/uazapi/runtime-config'
import { computeNextRun, buildOutgoingText, pickMessage, type ScheduleKind } from './schedule'

// ============================================================
// Envio dos avisos agendados. Usado pelo worker GET /api/avisos/cron.
//
// Ordem de cada execução:
//   1. Calcula a próxima data e grava (com condição no next_run_at
//      atual). Quem perder a corrida não envia — evita dupla entrega
//      se o cron for chamado duas vezes ao mesmo tempo.
//   2. Envia para o grupo e/ou o privado, um registro por destino em
//      scheduled_notice_runs.
// ============================================================

export interface NoticeRow {
  id: string
  account_id: string
  message_text: string
  message_texts: string[] | null
  send_to_group: boolean
  group_jid: string | null
  send_to_private: boolean
  private_phone: string | null
  mentions: Array<{ phone: string; name: string }> | null
  mention_all: boolean | null
  schedule_kind: ScheduleKind
  interval_value: number | null
  weekdays: number[] | null
  start_at: string
  next_run_at: string
  ends_at: string | null
  max_runs: number | null
  run_count: number
}

export interface DispatchSummary {
  processed: number
  sent: number
  failed: number
}

export async function runDueNotices(
  db: SupabaseClient,
  now: Date = new Date(),
  limit = 50,
): Promise<DispatchSummary> {
  const summary: DispatchSummary = { processed: 0, sent: 0, failed: 0 }

  const { data: due, error } = await db
    .from('scheduled_notices')
    .select('*')
    .eq('status', 'active')
    .lte('next_run_at', now.toISOString())
    .order('next_run_at', { ascending: true })
    .limit(limit)
  if (error) throw new Error(`Falha ao buscar avisos: ${error.message}`)

  for (const row of (due ?? []) as NoticeRow[]) {
    const scheduledFor = new Date(row.next_run_at)
    const spec = {
      kind: row.schedule_kind,
      intervalValue: row.interval_value,
      weekdays: row.weekdays,
      startAt: new Date(row.start_at),
      endsAt: row.ends_at ? new Date(row.ends_at) : null,
      maxRuns: row.max_runs,
    }
    const runCountAfter = row.run_count + 1
    const next = computeNextRun(spec, scheduledFor, runCountAfter, now)

    const { data: claimed } = await db
      .from('scheduled_notices')
      .update({
        next_run_at: next ? next.toISOString() : row.next_run_at,
        status: next ? 'active' : 'completed',
        run_count: runCountAfter,
        last_run_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq('id', row.id)
      .eq('status', 'active')
      .eq('next_run_at', row.next_run_at)
      .select('id')
      .maybeSingle()
    if (!claimed) continue

    summary.processed++
    const result = await sendNotice(db, row, scheduledFor, now)
    summary.sent += result.sent
    summary.failed += result.failed
  }

  return summary
}

async function sendNotice(
  db: SupabaseClient,
  row: NoticeRow,
  scheduledFor: Date,
  now: Date,
): Promise<{ sent: number; failed: number }> {
  const targets: Array<{ target: 'group' | 'private'; to: string; text: string; mentions?: string[]; mentionAll?: boolean }> = []
  const mentionPhones = (row.mentions ?? []).map((m) => m.phone)
  const messageText = pickMessage(row.message_texts?.length ? row.message_texts : [row.message_text])

  if (row.send_to_group && row.group_jid) {
    targets.push({
      target: 'group',
      to: row.group_jid,
      text: buildOutgoingText(messageText, mentionPhones, row.mention_all === true),
      mentions: mentionPhones,
      mentionAll: row.mention_all === true,
    })
  }
  if (row.send_to_private && row.private_phone) {
    targets.push({ target: 'private', to: row.private_phone, text: messageText })
  }

  let instance: Awaited<ReturnType<typeof resolveUazapiInstance>> | null = null
  let instanceError: string | null = null
  try {
    instance = await resolveUazapiInstance(db, row.account_id)
  } catch (err) {
    instanceError = err instanceof Error ? err.message : 'Instância Uazapi indisponível'
  }

  let sent = 0
  let failed = 0
  let lastError: string | null = null

  for (const t of targets) {
    let status: 'sent' | 'failed' = 'failed'
    let error: string | null = instanceError
    let messageId: string | null = null

    if (instance) {
      try {
        const res = await sendTextMessage({
          serverUrl: instance.serverUrl,
          apiToken: instance.instanceToken,
          to: t.to,
          text: t.text,
          mentions: t.mentions,
          mentionAll: t.mentionAll,
        })
        status = 'sent'
        messageId = res.messageId || null
      } catch (err) {
        error = err instanceof Error ? err.message : 'Falha ao enviar'
      }
    }

    if (status === 'sent') sent++
    else {
      failed++
      lastError = error
    }

    await db.from('scheduled_notice_runs').insert({
      notice_id: row.id,
      account_id: row.account_id,
      target: t.target,
      status,
      error: status === 'failed' ? error : null,
      uazapi_message_id: messageId,
      scheduled_for: scheduledFor.toISOString(),
      ran_at: now.toISOString(),
    })
  }

  if (lastError) {
    await db
      .from('scheduled_notices')
      .update({ last_error: lastError })
      .eq('id', row.id)
  } else if (sent > 0) {
    await db.from('scheduled_notices').update({ last_error: null }).eq('id', row.id)
  }

  return { sent, failed }
}
