import { describe, expect, it, vi } from 'vitest';

// Autenticação simulada: a chave de teste recebe os escopos pedidos pelo
// próprio teste, sem consultar o banco.
let grantedScopes: string[] = [];

vi.mock('@/lib/auth/api-context', () => ({
  requireApiKey: async (request: Request) => {
    const auth = request.headers.get('authorization');
    if (!auth) {
      const { ApiError } = await import('@/lib/api/v1/respond');
      throw new ApiError('unauthorized', 'Missing or invalid API key', 401);
    }
    return {
      authType: 'api_key',
      supabase: fakeSupabase(),
      accountId: '11111111-1111-4111-8111-111111111111',
      keyId: 'key-test',
      scopes: grantedScopes,
      createdBy: null,
    };
  },
}));

vi.mock('@/lib/rate-limit', () => ({
  RATE_LIMITS: { publicApi: {} },
  checkDistributedRateLimit: async () => ({
    success: true,
    limit: 100,
    remaining: 99,
    reset: Date.now() + 60_000,
  }),
}));

function fakeSupabase() {
  const payload = { data: [], error: null, count: 0 };
  const chain: Record<string, unknown> = {};
  const proxy = new Proxy(chain, {
    get(_t, prop) {
      if (prop === 'then') {
        return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
          Promise.resolve(payload).then(res, rej);
      }
      return () => proxy;
    },
  });
  return { from: () => proxy };
}

const { POST } = await import('./route');

const HEADERS = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
};

function rpc(method: string, params: unknown, id = 1, auth = 'Bearer wacrm_live_test') {
  const headers: Record<string, string> = { ...HEADERS };
  if (auth) headers.authorization = auth;
  return new Request('https://crm.test/api/mcp', {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
}

describe('POST /api/mcp', () => {
  it('recusa requisição sem chave com 401 no envelope da API', async () => {
    const res = await POST(rpc('initialize', {}, 1, ''));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe('unauthorized');
  });

  it('inicializa o protocolo e expõe o nome do servidor', async () => {
    grantedScopes = ['deals:read'];
    const res = await POST(
      rpc('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'teste', version: '1.0.0' },
      }),
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('"name":"procrm"');
  });

  it('lista só as ferramentas do escopo da chave', async () => {
    grantedScopes = ['deals:read', 'reports:read'];
    const res = await POST(rpc('tools/list', {}, 2));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('"name":"list_deals"');
    expect(text).toContain('"name":"crm_overview"');
    expect(text).not.toContain('"name":"delete_deal"');
    expect(text).not.toContain('"name":"send_message"');
  });
});
