import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { runDueNotices } from '@/lib/avisos/dispatch'

// Worker dos avisos agendados. Deve ser chamado de tempos em tempos
// (ex.: a cada 5 minutos) por um agendador externo, com o cabeçalho
// x-cron-secret igual a AUTOMATION_CRON_SECRET. Usa o mesmo segredo dos
// outros crons do CRM.
export async function GET(request: Request) {
  const expected = process.env.AUTOMATION_CRON_SECRET
  if (!expected) {
    return NextResponse.json({ error: 'cron não configurado' }, { status: 503 })
  }
  const supplied = request.headers.get('x-cron-secret') ?? ''
  const suppliedBuf = Buffer.from(supplied)
  const expectedBuf = Buffer.from(expected)
  if (
    suppliedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(suppliedBuf, expectedBuf)
  ) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  try {
    const summary = await runDueNotices(supabaseAdmin())
    return NextResponse.json(summary)
  } catch (err) {
    console.error('[avisos-cron]', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 })
  }
}
