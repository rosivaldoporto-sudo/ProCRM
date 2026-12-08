import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { resolveUazapiInstance } from '@/lib/uazapi/runtime-config'
import { listGroups } from '@/lib/uazapi/uazapi-client'

// Grupos disponíveis na conexão WhatsApp da conta (a que foi conectada
// por QR Code em Configurações).
export async function GET() {
  try {
    const { accountId } = await requireRole('agent')
    const db = supabaseAdmin()
    try {
      const instance = await resolveUazapiInstance(db, accountId)
      const groups = await listGroups({
        serverUrl: instance.serverUrl,
        apiToken: instance.instanceToken,
      })
      return NextResponse.json({ groups })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao listar grupos'
      console.error('[avisos] list groups failed:', message)
      return NextResponse.json(
        { error: 'Não foi possível listar os grupos. Confira se o WhatsApp está conectado em Configurações.' },
        { status: 502 },
      )
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
