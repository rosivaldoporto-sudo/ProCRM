import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';

/**
 * Situação do número ligado pela API oficial, para qualquer membro da
 * conta. A leitura de `whatsapp_config` no navegador é só de
 * administradores (migration 053): um atendente recebia zero linhas e a
 * caixa de entrada concluía, errado, que não havia número conectado.
 * Só o sim/não sai daqui, nunca as credenciais.
 */
export async function GET() {
  try {
    const { accountId } = await getCurrentAccount();
    const { data, error } = await supabaseAdmin()
      .from('whatsapp_config')
      .select('status')
      .eq('account_id', accountId)
      .maybeSingle();
    if (error) {
      console.error('[whatsapp-status] leitura falhou:', error.message);
      return NextResponse.json(
        { error: 'Falha ao buscar a conexão' },
        { status: 502 }
      );
    }
    return NextResponse.json({ connected: data?.status === 'connected' });
  } catch (error) {
    return toErrorResponse(error);
  }
}
