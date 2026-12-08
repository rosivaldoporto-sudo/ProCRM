import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { parseNoticeBody } from '@/lib/avisos/parse'
import { periodMs, type ScheduleKind } from '@/lib/avisos/schedule'

type Ctx = { params: Promise<{ id: string }> }

const UUID = /^[0-9a-f-]{36}$/i

// Edita um aviso (PUT, com o mesmo corpo da criação) ou muda o status
// (PATCH { status: 'active' | 'paused' | 'cancelled' }).

export async function PUT(request: Request, { params }: Ctx) {
  try {
    const { accountId } = await requireRole('agent')
    const { id } = await params
    if (!UUID.test(id)) return NextResponse.json({ error: 'Aviso não encontrado' }, { status: 404 })

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
    }
    const parsed = parseNoticeBody(body, new Date())
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.errors.join(' ') }, { status: 400 })
    }
    const db = supabaseAdmin()
    const { data, error } = await db
      .from('scheduled_notices')
      .update({ ...parsed.record, status: 'active', run_count: 0, last_error: null, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('account_id', accountId)
      .select('*')
      .maybeSingle()
    if (error) {
      console.error('[avisos] update failed:', error.message)
      return NextResponse.json({ error: 'Não foi possível salvar o aviso' }, { status: 500 })
    }
    if (!data) return NextResponse.json({ error: 'Aviso não encontrado' }, { status: 404 })
    return NextResponse.json({ notice: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { accountId } = await requireRole('agent')
    const { id } = await params
    if (!UUID.test(id)) return NextResponse.json({ error: 'Aviso não encontrado' }, { status: 404 })

    const body = (await request.json().catch(() => null)) as { status?: string } | null
    const status = body?.status
    if (status !== 'active' && status !== 'paused' && status !== 'cancelled') {
      return NextResponse.json({ error: 'Status inválido' }, { status: 400 })
    }
    const db = supabaseAdmin()
    const { data: current } = await db
      .from('scheduled_notices')
      .select('id, status, schedule_kind, interval_value, start_at, next_run_at')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle()
    if (!current) return NextResponse.json({ error: 'Aviso não encontrado' }, { status: 404 })

    // Retomar um aviso pausado não pode disparar tudo de uma vez: se o
    // próximo horário ficou no passado, a próxima execução é a primeira
    // futura da série. Envio único já passado não volta a ser ativo.
    if (current.status === 'completed' && status !== 'cancelled') {
      return NextResponse.json(
        { error: 'Este aviso já foi concluído. Edite-o para criar uma nova série.' },
        { status: 400 },
      )
    }
    const update: Record<string, unknown> = { status, updated_at: new Date().toISOString() }
    if (status === 'active' && current.status !== 'active') {
      const next = new Date(current.next_run_at as string)
      if (next.getTime() < Date.now()) {
        if (current.schedule_kind === 'once') {
          return NextResponse.json(
            { error: 'Este envio único já passou. Edite o aviso para marcar outro horário.' },
            { status: 400 },
          )
        }
        const step = periodMs(current.schedule_kind as ScheduleKind, (current.interval_value as number) ?? null)
        if (step) {
          const start = new Date(current.start_at as string).getTime()
          const n = Math.floor((Date.now() - start) / step) + 1
          update.next_run_at = new Date(start + n * step).toISOString()
        }
      }
    }

    const { data, error } = await db
      .from('scheduled_notices')
      .update(update)
      .eq('id', id)
      .eq('account_id', accountId)
      .select('*')
      .single()
    if (error || !data) {
      return NextResponse.json({ error: 'Não foi possível atualizar o aviso' }, { status: 500 })
    }
    return NextResponse.json({ notice: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}
