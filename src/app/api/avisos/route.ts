import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { parseNoticeBody } from '@/lib/avisos/parse'

// Avisos agendados: lista e criação. Escrita exige papel de agente
// ou superior; a conta é sempre a do usuário logado.

export async function GET() {
  try {
    const { accountId } = await requireRole('agent')
    const db = supabaseAdmin()
    const { data, error } = await db
      .from('scheduled_notices')
      .select('*')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) {
      console.error('[avisos] list failed:', error.message)
      return NextResponse.json({ error: 'Erro ao carregar avisos' }, { status: 500 })
    }
    return NextResponse.json({ notices: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('agent')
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
      .insert({ ...parsed.record, account_id: accountId, created_by: userId, status: 'active' })
      .select('*')
      .single()
    if (error || !data) {
      console.error('[avisos] insert failed:', error?.message)
      return NextResponse.json({ error: 'Não foi possível salvar o aviso' }, { status: 500 })
    }
    return NextResponse.json({ notice: data }, { status: 201 })
  } catch (err) {
    return toErrorResponse(err)
  }
}
