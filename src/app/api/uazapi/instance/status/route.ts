import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { canEditSettings } from '@/lib/auth/roles';
import { instanceStatus } from '@/lib/uazapi/uazapi-client';
import {
  uazapiEnvConfigured,
  uazapiEnvConfig,
  getCachedInstanceToken,
} from '@/lib/uazapi/runtime-config';

export async function GET() {
  try {
    const { accountId, role } = await getCurrentAccount();
    const mayPairDevice = canEditSettings(role);

    if (!uazapiEnvConfigured()) {
      return NextResponse.json({
        connected: false,
        configured: false,
        status: 'disconnected',
        reason: 'env_missing',
        message: 'UAZAPI_SERVER_URL não está definida no ambiente.',
      });
    }

    const instanceToken = await getCachedInstanceToken(
      supabaseAdmin(),
      accountId
    );
    if (!instanceToken) {
      return NextResponse.json({
        connected: false,
        configured: true,
        status: 'disconnected',
        reason: 'no_instance',
        message: 'A instância ainda não foi criada: clique em Conectar WhatsApp.',
      });
    }

    const env = uazapiEnvConfig();
    let result;
    try {
      result = await instanceStatus({
        serverUrl: env.serverUrl,
        apiToken: instanceToken,
      });
    } catch (err) {
      // O token guardado não existe mais na Uazapi (instância recriada ou
      // removida). Não é um erro do servidor: o usuário só precisa conectar
      // de novo para gerar uma instância e um QR válidos.
      console.warn(
        '[uazapi-status] token rejeitado pela Uazapi:',
        err instanceof Error ? err.message : err
      );
      return NextResponse.json({
        connected: false,
        configured: true,
        status: 'disconnected',
        reason: 'invalid_token',
        message:
          'A conexão do WhatsApp expirou. Clique em Conectar WhatsApp para gerar um novo QR code.',
      });
    }

    // Sync status to DB. The table's CHECK constraint only allows
    // disconnected/connected/qrcode — collapse `connecting` into
    // `qrcode` (a connect attempt is in flight).
    const dbStatus =
      result.status === 'connected'
        ? 'connected'
        : result.status === 'connecting' || result.qrCode
          ? 'qrcode'
          : 'disconnected';

    const { error: upsertError } = await supabaseAdmin()
      .from('uazapi_config')
      // update (não upsert): o upsert valida colunas NOT NULL (instance_name,
      // api_token) mesmo quando a linha já existe, e falhava silenciosamente.
      .update({
        status: dbStatus,
        qr_code: result.qrCode || null,
        connected_at:
          result.status === 'connected' ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq('account_id', accountId);
    if (upsertError) {
      console.error(
        '[uazapi-status] state upsert failed (send will report not-connected):',
        upsertError.message
      );
    }

    return NextResponse.json({
      connected: result.status === 'connected',
      configured: true,
      status: result.status,
      // QR/pairing codes grant control of the WhatsApp account. Never
      // expose them to agents/viewers who call this route from DevTools.
      qr_code: mayPairDevice ? result.qrCode || null : null,
      pairing_code: mayPairDevice ? result.pairingCode || null : null,
      profile_name: result.profileName || null,
      instance_name: env.instanceName,
    });
  } catch (error) {
    console.error('Error in Uazapi status:', error);
    const authResponse = toErrorResponse(error);
    if (authResponse.status !== 500) return authResponse;
    return NextResponse.json(
      {
        connected: false,
        configured: true,
        reason: 'uazapi_error',
        message: 'O status da Uazapi está indisponível no momento.',
      },
      { status: 502 }
    );
  }
}
