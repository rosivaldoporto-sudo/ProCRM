// Relatórios e indicadores. Todas as consultas são filtradas pela conta.

import { z } from 'zod';

import { defineTool, ToolError, uuid, type AnyTool, type McpCtx } from '@/lib/mcp/core';

const LIMIT_ROWS = 50000;

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

async function countMessages(
  ctx: McpCtx,
  sinceIso: string,
  direction: 'inbound' | 'outbound',
): Promise<number> {
  let query = ctx.supabase
    .from('messages')
    .select('id, conversations!inner(account_id)', { count: 'exact', head: true })
    .eq('conversations.account_id', ctx.accountId)
    .gte('created_at', sinceIso);
  query =
    direction === 'inbound'
      ? query.eq('sender_type', 'customer')
      : query.neq('sender_type', 'customer');
  const { count, error } = await query;
  if (error) throw new ToolError('Falha ao contar mensagens');
  return count ?? 0;
}

export const reportTools: AnyTool[] = [
  defineTool({
    name: 'crm_overview',
    title: 'Visão geral do CRM',
    description:
      'Indicadores gerais: total de contatos, conversas por status, negócios abertos/ganhos/perdidos com valores, e mensagens recebidas e enviadas nos últimos 7 e 30 dias.',
    scope: 'reports:read',
    readOnly: true,
    input: {},
    run: async (_args, ctx) => {
      const base = () =>
        ctx.supabase.from('conversations').select('id', { count: 'exact', head: true }).eq('account_id', ctx.accountId);

      const [contacts, convOpen, convPending, convClosed, dealsRows] = await Promise.all([
        ctx.supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('account_id', ctx.accountId),
        base().eq('status', 'open'),
        base().eq('status', 'pending'),
        base().eq('status', 'closed'),
        ctx.supabase.from('deals').select('status, value').eq('account_id', ctx.accountId).limit(LIMIT_ROWS),
      ]);

      const deals = { open: { count: 0, value: 0 }, won: { count: 0, value: 0 }, lost: { count: 0, value: 0 } };
      for (const d of dealsRows.data ?? []) {
        const bucket = deals[d.status as 'open' | 'won' | 'lost'];
        if (bucket) {
          bucket.count += 1;
          bucket.value += Number(d.value ?? 0);
        }
      }

      const [in7, out7, in30, out30] = await Promise.all([
        countMessages(ctx, daysAgoIso(7), 'inbound'),
        countMessages(ctx, daysAgoIso(7), 'outbound'),
        countMessages(ctx, daysAgoIso(30), 'inbound'),
        countMessages(ctx, daysAgoIso(30), 'outbound'),
      ]);

      return {
        contacts: contacts.count ?? 0,
        conversations: {
          open: convOpen.count ?? 0,
          pending: convPending.count ?? 0,
          closed: convClosed.count ?? 0,
        },
        deals,
        messages: {
          last_7_days: { inbound: in7, outbound: out7 },
          last_30_days: { inbound: in30, outbound: out30 },
        },
      };
    },
  }),

  defineTool({
    name: 'pipeline_report',
    title: 'Relatório do pipeline',
    description:
      'Funil de um pipeline: por etapa, negócios abertos (quantidade e valor), e no total ganhos, perdidos e taxa de conversão.',
    scope: 'reports:read',
    readOnly: true,
    input: { pipeline_id: uuid() },
    run: async (args, ctx) => {
      const { data: pipeline } = await ctx.supabase
        .from('pipelines')
        .select('id, name')
        .eq('id', args.pipeline_id)
        .eq('account_id', ctx.accountId)
        .maybeSingle();
      if (!pipeline) throw new ToolError('Pipeline não encontrado');

      const [{ data: stages }, { data: deals }] = await Promise.all([
        ctx.supabase.from('pipeline_stages').select('id, name, position').eq('pipeline_id', args.pipeline_id).order('position'),
        ctx.supabase
          .from('deals')
          .select('stage_id, status, value')
          .eq('pipeline_id', args.pipeline_id)
          .eq('account_id', ctx.accountId)
          .limit(LIMIT_ROWS),
      ]);

      const byStage = new Map<string, { open: number; open_value: number; won: number; lost: number }>();
      let won = 0;
      let lost = 0;
      for (const d of deals ?? []) {
        const k = d.stage_id as string;
        const cur = byStage.get(k) ?? { open: 0, open_value: 0, won: 0, lost: 0 };
        const v = Number(d.value ?? 0);
        if (d.status === 'open') {
          cur.open += 1;
          cur.open_value += v;
        } else if (d.status === 'won') {
          cur.won += 1;
          won += 1;
        } else if (d.status === 'lost') {
          cur.lost += 1;
          lost += 1;
        }
        byStage.set(k, cur);
      }

      const closed = won + lost;
      return {
        pipeline: pipeline.name,
        stages: (stages ?? []).map((s) => ({
          stage: s.name,
          ...(byStage.get(s.id as string) ?? { open: 0, open_value: 0, won: 0, lost: 0 }),
        })),
        totals: {
          won,
          lost,
          conversion_rate: closed > 0 ? Number((won / closed).toFixed(4)) : null,
        },
      };
    },
  }),

  defineTool({
    name: 'conversations_report',
    title: 'Relatório de conversas por dia',
    description:
      'Conversas criadas por dia nos últimos N dias, com a divisão por status. Útil para ver tendências de atendimento.',
    scope: 'reports:read',
    readOnly: true,
    input: { days: z.number().int().min(1).max(365).default(30) },
    run: async (args, ctx) => {
      const { data, error } = await ctx.supabase
        .from('conversations')
        .select('created_at, status')
        .eq('account_id', ctx.accountId)
        .gte('created_at', daysAgoIso(args.days))
        .limit(LIMIT_ROWS);
      if (error) throw new ToolError('Falha ao gerar o relatório');

      const days = new Map<string, { total: number; open: number; pending: number; closed: number }>();
      for (const row of data ?? []) {
        const day = String(row.created_at).slice(0, 10);
        const cur = days.get(day) ?? { total: 0, open: 0, pending: 0, closed: 0 };
        cur.total += 1;
        const s = row.status as 'open' | 'pending' | 'closed';
        if (s in cur) cur[s] += 1;
        days.set(day, cur);
      }

      const series = [...days.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, v]) => ({ day, ...v }));
      return {
        days: args.days,
        total: series.reduce((acc, d) => acc + d.total, 0),
        series,
      };
    },
  }),
];
