// ============================================================
// /api/mcp — servidor MCP do ProCRM (Streamable HTTP).
//
// Conecte o Claude com:
//   claude mcp add --transport http procrm https://SEU-DOMINIO/api/mcp \
//     --header "Authorization: Bearer wacrm_live_..."
//
// Autenticação: API key do ProCRM (Configurações → Chaves de API). A
// chave define as ferramentas visíveis, pelos escopos marcados nela.
// Sem escopo nenhum, só `whoami` aparece.
//
// Stateless: cada POST cria um servidor MCP novo. Não há sessão em
// memória, o que funciona em qualquer instância do deploy.
// ============================================================

import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { after } from 'next/server';

import { requireApiKey } from '@/lib/auth/api-context';
import { toApiErrorResponse, rateLimited } from '@/lib/api/v1/respond';
import { checkDistributedRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { buildMcpServer } from '@/lib/mcp/server';
import { createAuditUserResolver, type McpCtx } from '@/lib/mcp/core';

// Envios em massa (transmissões) rodam depois da resposta; dá folga para
// o fan-out curto antes de o plano de hospedagem cortar.
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

async function handle(request: Request): Promise<Response> {
  try {
    const key = await requireApiKey(request);

    // Limite por chave para o endpoint inteiro (cada chamada pode gerar
    // leituras pesadas ou envios reais).
    const budget = await checkDistributedRateLimit(
      `mcp:${key.keyId}`,
      RATE_LIMITS.publicApi,
    );
    if (!budget.success) throw rateLimited(budget);

    const ctx: McpCtx = {
      supabase: key.supabase,
      accountId: key.accountId,
      keyId: key.keyId,
      scopes: key.scopes,
      background: (task) => {
        after(async () => {
          try {
            await task();
          } catch (err) {
            console.error('[mcp] tarefa em segundo plano falhou:', err);
          }
        });
      },
      auditUserId: createAuditUserResolver(key.supabase, key.accountId),
    };

    const { server } = buildMcpServer(ctx);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    return await transport.handleRequest(request);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
