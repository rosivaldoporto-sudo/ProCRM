import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { resolveUazapiInstance } from '@/lib/uazapi/runtime-config'
import { getGroupParticipants } from '@/lib/uazapi/uazapi-client'
import { isGroupJid } from '@/lib/avisos/schedule'

// Participantes de um grupo, para escolher quem marcar no aviso.
export async function GET(request: Request) {
  try {
    const { accountId } = await requireRole('agent')
    const jid = new URL(request.url).searchParams.get('jid') ?? ''
    if (!isGroupJid(jid)) {
      return NextResponse.json({ error: 'Grupo inválido' }, { status: 400 })
    }
    const db = supabaseAdmin()
    try {
      const instance = await resolveUazapiInstance(db, accountId)
      const participants = await getGroupParticipants({
        serverUrl: instance.serverUrl,
        apiToken: instance.instanceToken,
        groupJid: jid,
      })
      return NextResponse.json({ participants })
    } catch (err) {
      console.error('[avisos] participants failed:', err instanceof Error ? err.message : err)
      return NextResponse.json({ error: 'Não foi possível carregar os participantes do grupo' }, { status: 502 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
