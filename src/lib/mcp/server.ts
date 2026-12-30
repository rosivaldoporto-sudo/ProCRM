// ============================================================
// Monta o servidor MCP do ProCRM para uma requisição autenticada.
//
// Um servidor novo por requisição (modo stateless): a chave define
// quais ferramentas aparecem, e nada fica em memória entre chamadas.
// ============================================================

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import { registerTools, type AnyTool, type McpCtx } from '@/lib/mcp/core';
import { contactTools } from '@/lib/mcp/tools/contacts';
import { conversationTools } from '@/lib/mcp/tools/conversations';
import { pipelineTools } from '@/lib/mcp/tools/pipeline';
import { automationTools } from '@/lib/mcp/tools/automations';
import { broadcastTools, quickReplyTools, leadFormTools } from '@/lib/mcp/tools/broadcasts';
import { reportTools } from '@/lib/mcp/tools/reports';

export const MCP_SERVER_VERSION = '1.0.0';

const INSTRUCTIONS = `Você está conectado ao ProCRM, um CRM de WhatsApp. Principais conceitos:
- Contatos têm telefone (E.164), nome, e-mail, empresa e tags.
- Conversas ligam um contato às mensagens. Status: open, pending, closed.
- Pipelines são funis do Kanban; etapas são colunas; negócios (deals) ficam em uma etapa e têm valor e status open/won/lost.
- Automações disparam ações por gatilho; flows são fluxos com nós.
- Transmissões enviam um modelo aprovado do WhatsApp em massa.
Ações de envio (mensagens, transmissões) e exclusões são reais e irreversíveis: confirme com o usuário antes. Exclusões exigem confirm=true.
Use as ferramentas de leitura para analisar antes de alterar.`;

/** Identidade e escopos da chave. Disponível para qualquer chave válida. */
function whoamiTool(ctx: McpCtx) {
  return {
    name: 'whoami',
    title: 'Identidade da chave',
    description:
      'Mostra a conta conectada e os escopos desta chave. Mostra quais áreas do CRM podem ser acessadas.',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    handler: async () => ({
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            { account_id: ctx.accountId, key_id: ctx.keyId, scopes: ctx.scopes },
            null,
            2,
          ),
        },
      ],
      isError: false,
    }),
  };
}

const ALL_TOOLS: AnyTool[] = [
  ...contactTools,
  ...conversationTools,
  ...pipelineTools,
  ...automationTools,
  ...broadcastTools,
  ...quickReplyTools,
  ...leadFormTools,
  ...reportTools,
];

export interface BuiltServer {
  server: McpServer;
  tools: string[];
}

export function buildMcpServer(ctx: McpCtx): BuiltServer {
  const server = new McpServer(
    { name: 'procrm', version: MCP_SERVER_VERSION },
    { instructions: INSTRUCTIONS },
  );

  const who = whoamiTool(ctx);
  server.registerTool(
    who.name,
    {
      title: who.title,
      description: who.description,
      inputSchema: {},
      annotations: who.annotations,
    },
    who.handler,
  );

  const registered = registerTools(server, ALL_TOOLS, ctx);
  return { server, tools: [who.name, ...registered] };
}
