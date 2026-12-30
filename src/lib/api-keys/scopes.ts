// ============================================================
// API key scopes — pure, unit-testable, no I/O.
//
// Authorization for the public API and the MCP server is *scopes-only*:
// a key's capabilities are defined entirely by the scopes granted to it
// at creation, independent of the role of the user who minted it. (We
// still gate *key creation* at admin+, so only trusted members can
// hand out capabilities — see the management routes.)
//
// A scope is `<resource>:<action>`. Endpoints declare the single
// scope they require; `requireApiKey(request, scope)` enforces it.
// Adding a capability = one entry here + the endpoint/tool that checks
// it. No migration needed (the DB stores scopes as a free `text[]`).
//
// Destructive actions (`*:delete`) are separate scopes on purpose: a
// key that can edit a deal should not be able to delete it unless the
// owner ticked that box too.
// ============================================================

export const API_SCOPES = [
  // Mensagens e conversas
  'messages:send',
  'messages:read',
  'conversations:read',
  'conversations:write',
  'conversations:delete',
  // Contatos e tags
  'contacts:read',
  'contacts:write',
  'contacts:delete',
  'tags:manage',
  // Kanban: pipelines, etapas e negócios
  'pipelines:read',
  'pipelines:write',
  'pipelines:delete',
  'deals:read',
  'deals:write',
  'deals:delete',
  // Automações e flows
  'automations:read',
  'automations:write',
  'automations:delete',
  'flows:read',
  'flows:delete',
  // Transmissões, respostas rápidas, formulários
  'broadcasts:read',
  'broadcasts:send',
  'quick_replies:read',
  'quick_replies:write',
  'quick_replies:delete',
  'lead_forms:read',
  // Relatórios
  'reports:read',
  // Integrações
  'webhooks:manage',
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

/** Human-readable descriptions, surfaced in the key-creation UI. */
export const SCOPE_DESCRIPTIONS: Record<ApiScope, string> = {
  'messages:send': 'Enviar mensagens no WhatsApp',
  'messages:read': 'Ler mensagens e a situação de entrega',
  'conversations:read': 'Listar e ler conversas',
  'conversations:write': 'Alterar status, responsável e marcar conversas como lidas',
  'conversations:delete': 'Excluir conversas e seu histórico',
  'contacts:read': 'Listar e ler contatos',
  'contacts:write': 'Criar e atualizar contatos e suas anotações',
  'contacts:delete': 'Excluir contatos',
  'tags:manage': 'Criar e excluir tags',
  'pipelines:read': 'Ler pipelines (Kanban) e suas etapas',
  'pipelines:write': 'Criar e editar pipelines e etapas',
  'pipelines:delete': 'Excluir pipelines e etapas',
  'deals:read': 'Listar e ler negócios',
  'deals:write': 'Criar, editar e mover negócios entre etapas',
  'deals:delete': 'Excluir negócios',
  'automations:read': 'Listar e ler automações',
  'automations:write': 'Editar e ativar ou desativar automações',
  'automations:delete': 'Excluir automações',
  'flows:read': 'Listar e ler flows',
  'flows:delete': 'Excluir flows',
  'broadcasts:read': 'Listar e acompanhar transmissões',
  'broadcasts:send': 'Lançar campanhas de transmissão',
  'quick_replies:read': 'Listar respostas rápidas',
  'quick_replies:write': 'Criar e editar respostas rápidas',
  'quick_replies:delete': 'Excluir respostas rápidas',
  'lead_forms:read': 'Listar formulários de captação',
  'reports:read': 'Gerar relatórios e indicadores do CRM',
  'webhooks:manage': 'Registrar e gerenciar webhooks de eventos',
};

/** Type-narrow an unknown value into a valid `ApiScope`. */
export function isApiScope(value: unknown): value is ApiScope {
  return (
    typeof value === 'string' &&
    (API_SCOPES as readonly string[]).includes(value)
  );
}

/**
 * Validate and de-duplicate a caller-supplied scope list. Returns
 * the cleaned list, or `null` if any entry is not a known scope
 * (callers turn that into a 400). An empty input is valid — it
 * yields a key that authenticates but can't do anything beyond the
 * scope-free endpoints (e.g. `GET /api/v1/me`).
 */
export function normalizeScopes(input: unknown): ApiScope[] | null {
  if (!Array.isArray(input)) return null;
  const out: ApiScope[] = [];
  for (const entry of input) {
    if (!isApiScope(entry)) return null;
    if (!out.includes(entry)) out.push(entry);
  }
  return out;
}

/**
 * True iff `granted` contains `required`. The single source of
 * truth for "is this key allowed to do X?" — both `requireApiKey`
 * and any future inline check should call this rather than poking
 * at the array directly.
 */
export function hasScope(
  granted: readonly string[],
  required: ApiScope
): boolean {
  return granted.includes(required);
}
