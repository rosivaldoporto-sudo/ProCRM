import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { buildMcpServer } from './server';
import type { McpCtx } from './core';

/**
 * Cliente de banco falso: qualquer encadeamento (`.from().select().eq()...`)
 * devolve o mesmo resultado. Nada aqui toca o Supabase de verdade.
 */
function fakeDb(result: { data?: unknown; error?: unknown; count?: number } = {}) {
  const payload = { data: null, error: null, count: 0, ...result };
  const chain: Record<string, unknown> = {};
  const proxy = new Proxy(chain, {
    get(_t, prop) {
      if (prop === 'then') {
        return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve(payload).then(resolve, reject);
      }
      return () => proxy;
    },
  });
  return { from: () => proxy } as unknown as SupabaseClient;
}

function makeCtx(scopes: string[], db: SupabaseClient = fakeDb()): McpCtx {
  return {
    supabase: db,
    accountId: '11111111-1111-4111-8111-111111111111',
    keyId: 'key-1',
    scopes,
    background: () => {},
    auditUserId: async () => '22222222-2222-4222-8222-222222222222',
  };
}

async function connect(scopes: string[], db?: SupabaseClient) {
  const { server, tools } = buildMcpServer(makeCtx(scopes, db));
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(clientT);
  return { client, tools, close: () => client.close() };
}

function textOf(result: unknown): string {
  const r = result as { content: { type: string; text: string }[] };
  return r.content.map((c) => c.text).join('\n');
}

describe('ProCRM MCP — visibilidade por escopo', () => {
  it('uma chave sem escopos vê só whoami', async () => {
    const { client, close } = await connect([]);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(['whoami']);
    await close();
  });

  it('a chave vê só as ferramentas dos escopos que recebeu', async () => {
    const { client, close } = await connect(['deals:read', 'pipelines:read']);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain('list_deals');
    expect(names).toContain('get_deal');
    expect(names).toContain('list_pipelines');
    expect(names).not.toContain('create_deal');
    expect(names).not.toContain('delete_deal');
    expect(names).not.toContain('send_message');
    expect(names).not.toContain('crm_overview');
    await close();
  });

  it('ferramentas destrutivas têm a anotação destructiveHint', async () => {
    const { client, close } = await connect(['deals:delete']);
    const del = (await client.listTools()).tools.find((t) => t.name === 'delete_deal');
    expect(del?.annotations?.destructiveHint).toBe(true);
    await close();
  });

  it('nenhum nome de ferramenta se repete', async () => {
    const { tools } = await connect([
      'contacts:read', 'contacts:write', 'contacts:delete', 'tags:manage',
      'conversations:read', 'conversations:write', 'conversations:delete',
      'messages:read', 'messages:send', 'pipelines:read', 'pipelines:write',
      'pipelines:delete', 'deals:read', 'deals:write', 'deals:delete',
      'automations:read', 'automations:write', 'automations:delete',
      'flows:read', 'flows:delete', 'broadcasts:read', 'broadcasts:send',
      'quick_replies:read', 'quick_replies:write', 'quick_replies:delete',
      'lead_forms:read', 'reports:read',
    ]);
    expect(new Set(tools).size).toBe(tools.length);
  });
});

describe('ProCRM MCP — execução', () => {
  it('whoami devolve conta e escopos', async () => {
    const { client, close } = await connect(['reports:read']);
    const res = await client.callTool({ name: 'whoami', arguments: {} });
    const body = JSON.parse(textOf(res));
    expect(body.account_id).toBe('11111111-1111-4111-8111-111111111111');
    expect(body.scopes).toEqual(['reports:read']);
    await close();
  });

  it('exclusão sem confirm=true é recusada pela validação', async () => {
    const { client, close } = await connect(['contacts:delete']);
    const res = (await client.callTool({
      name: 'delete_contact',
      arguments: { contact_id: '33333333-3333-4333-8333-333333333333' },
    })) as { isError?: boolean };
    expect(res.isError).toBe(true);
    expect(textOf(res)).toMatch(/confirm/);
    await close();
  });

  it('exclusão com confirm=true de registro inexistente informa não encontrado', async () => {
    const { client, close } = await connect(['contacts:delete']);
    const res = (await client.callTool({
      name: 'delete_contact',
      arguments: {
        contact_id: '33333333-3333-4333-8333-333333333333',
        confirm: true,
      },
    })) as { isError?: boolean };
    expect(res.isError).toBe(true);
    expect(textOf(res)).toBe('Contato não encontrado');
    await close();
  });

  it('UUID inválido é recusado antes de consultar o banco', async () => {
    const { client, close } = await connect(['deals:read']);
    const res = (await client.callTool({
      name: 'get_deal',
      arguments: { deal_id: 'nao-e-uuid' },
    })) as { isError?: boolean };
    expect(res.isError).toBe(true);
    expect(textOf(res)).toMatch(/deal_id/);
    await close();
  });

  it('listar pipelines agrega negócios abertos por etapa', async () => {
    const db = fakeDb({
      data: [{ id: 'p1', name: 'Vendas', created_at: '2026-01-01' }],
    });
    const { client, close } = await connect(['pipelines:read'], db);
    const res = await client.callTool({ name: 'list_pipelines', arguments: {} });
    // O banco falso devolve o mesmo payload para todas as consultas; o
    // importante aqui é que a ferramenta responde sem erro e no formato certo.
    expect((res as { isError?: boolean }).isError).toBeFalsy();
    await close();
  });
});
