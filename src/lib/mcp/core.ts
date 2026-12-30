// ============================================================
// ProCRM MCP — núcleo: contexto da chamada, definição de ferramentas
// e registro no servidor.
//
// Cada ferramenta declara o escopo de API key que exige. Ferramentas
// cujo escopo a chave não tem nem são registradas (o modelo nem as vê).
// Na execução a checagem de escopo é repetida, por segurança.
//
// Erros de regra de negócio viram `isError: true` no resultado da
// ferramenta (o modelo lê a mensagem e corrige), não erro de protocolo.
// ============================================================

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import type { ApiScope } from '@/lib/api-keys/scopes';
import { resolveAuditUserId } from '@/lib/api/v1/contacts';

/** Contexto de uma requisição MCP autenticada. */
export interface McpCtx {
  /** Cliente service-role. Toda consulta DEVE filtrar por `accountId`. */
  supabase: SupabaseClient;
  accountId: string;
  keyId: string;
  scopes: readonly string[];
  /** Executa trabalho depois da resposta (ex.: fan-out de transmissão). */
  background: (task: () => Promise<unknown>) => void;
  /** Usuário de auditoria da conta (mesma regra da API pública), memoizado. */
  auditUserId: () => Promise<string>;
}

export function createAuditUserResolver(
  supabase: SupabaseClient,
  accountId: string,
): () => Promise<string> {
  let cached: Promise<string> | null = null;
  return () => {
    cached ??= resolveAuditUserId(supabase, accountId);
    return cached;
  };
}

/** Erro esperado de regra de negócio, mostrado ao modelo. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

type Shape = z.ZodRawShape;

export interface ToolDef<S extends Shape> {
  name: string;
  title: string;
  description: string;
  scope: ApiScope;
  input: S;
  /** Só leitura: não altera nada. */
  readOnly?: boolean;
  /** Apaga ou sobrescreve dados. Clientes costumam pedir confirmação. */
  destructive?: boolean;
  run: (args: z.infer<z.ZodObject<S>>, ctx: McpCtx) => Promise<unknown>;
}

/** Forma apagada usada na lista de ferramentas do registro. */
export interface AnyTool {
  name: string;
  title: string;
  description: string;
  scope: ApiScope;
  input: Shape;
  readOnly: boolean;
  destructive: boolean;
  invoke: (raw: unknown, ctx: McpCtx) => Promise<unknown>;
}

export function defineTool<S extends Shape>(def: ToolDef<S>): AnyTool {
  const schema = z.object(def.input);
  return {
    name: def.name,
    title: def.title,
    description: def.description,
    scope: def.scope,
    input: def.input,
    readOnly: def.readOnly ?? false,
    destructive: def.destructive ?? false,
    invoke: async (raw, ctx) => {
      const parsed = schema.parse(raw ?? {});
      return def.run(parsed as z.infer<z.ZodObject<S>>, ctx);
    },
  };
}

/** Converte resultado em conteúdo MCP (JSON legível). */
function textResult(value: unknown, isError = false) {
  const text =
    typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  return {
    content: [{ type: 'text' as const, text }],
    isError,
  };
}

function messageOf(err: unknown): string {
  if (err instanceof ToolError) return err.message;
  if (err instanceof z.ZodError) {
    return err.issues
      .map((i) => `${i.path.join('.') || 'entrada'}: ${i.message}`)
      .join('; ');
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === 'string' && m) return m;
  }
  console.error('[mcp] erro inesperado:', err);
  return 'Erro interno ao executar a ferramenta';
}

/**
 * Registra no servidor só as ferramentas cujo escopo a chave possui.
 * Devolve os nomes registrados (para log e testes).
 */
export function registerTools(
  server: McpServer,
  tools: AnyTool[],
  ctx: McpCtx,
): string[] {
  const registered: string[] = [];
  for (const tool of tools) {
    if (!ctx.scopes.includes(tool.scope)) continue;
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        annotations: {
          title: tool.title,
          readOnlyHint: tool.readOnly,
          destructiveHint: tool.destructive,
          openWorldHint: false,
        },
      },
      async (args: unknown) => {
        if (!ctx.scopes.includes(tool.scope)) {
          return textResult(
            `Esta chave não tem o escopo '${tool.scope}'.`,
            true,
          );
        }
        try {
          const result = await tool.invoke(args, ctx);
          return textResult(result ?? { ok: true });
        } catch (err) {
          return textResult(messageOf(err), true);
        }
      },
    );
    registered.push(tool.name);
  }
  return registered;
}

// ----------------------------------------------------------------
// Utilitários de entrada compartilhados pelas ferramentas.
// ----------------------------------------------------------------

export const uuid = () => z.string().uuid();

export const limitField = (max = 200, def = 50) =>
  z
    .number()
    .int()
    .min(1)
    .max(max)
    .default(def)
    .describe(`Quantidade (1 a ${max}, padrão ${def})`);

export const offsetField = z
  .number()
  .int()
  .min(0)
  .default(0)
  .describe('Deslocamento para paginação (0 na primeira página)');

/** Exclusão exige confirmação explícita. */
export const confirmField = z
  .literal(true)
  .describe('Deve ser true. Confirma que o registro será apagado de forma permanente.');

/** Remove caracteres que quebram filtros `.or()` do PostgREST. */
export function sanitizeSearch(term: string): string {
  return term.replace(/[%_,()'"\\]/g, ' ').trim().slice(0, 100);
}
