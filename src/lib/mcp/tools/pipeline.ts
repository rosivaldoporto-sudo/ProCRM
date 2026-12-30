// Ferramentas do Kanban: pipelines, etapas e negócios (deals).

import { z } from 'zod';

import {
  confirmField,
  defineTool,
  limitField,
  offsetField,
  ToolError,
  uuid,
  type AnyTool,
  type McpCtx,
} from '@/lib/mcp/core';

const colorField = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .describe('Cor em hexadecimal, ex.: #6366f1');

const dateField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe('Data no formato AAAA-MM-DD');

const DEFAULT_STAGE_COLOR = '#64748b';

async function requirePipeline(ctx: McpCtx, id: string) {
  const { data, error } = await ctx.supabase
    .from('pipelines')
    .select('id, name')
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .maybeSingle();
  if (error) throw new ToolError('Falha ao buscar o pipeline');
  if (!data) throw new ToolError('Pipeline não encontrado');
  return data as { id: string; name: string };
}

async function requireStage(ctx: McpCtx, id: string) {
  const { data, error } = await ctx.supabase
    .from('pipeline_stages')
    .select('id, pipeline_id, name, position, color, pipelines!inner(account_id)')
    .eq('id', id)
    .eq('pipelines.account_id', ctx.accountId)
    .maybeSingle();
  if (error) throw new ToolError('Falha ao buscar a etapa');
  if (!data) throw new ToolError('Etapa não encontrada');
  const row = data as { id: string; pipeline_id: string; name: string; position: number; color: string };
  return {
    id: row.id,
    pipeline_id: row.pipeline_id,
    name: row.name,
    position: row.position,
    color: row.color,
  };
}

async function requireDeal(ctx: McpCtx, id: string) {
  const { data, error } = await ctx.supabase
    .from('deals')
    .select('*')
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .maybeSingle();
  if (error) throw new ToolError('Falha ao buscar o negócio');
  if (!data) throw new ToolError('Negócio não encontrado');
  return data as Record<string, unknown> & { id: string; pipeline_id: string; stage_id: string };
}

export const pipelineTools: AnyTool[] = [
  defineTool({
    name: 'list_pipelines',
    title: 'Listar pipelines (Kanban)',
    description:
      'Lista os pipelines com suas etapas em ordem, mostrando quantos negócios abertos e o valor total há em cada etapa.',
    scope: 'pipelines:read',
    readOnly: true,
    input: {},
    run: async (_args, ctx) => {
      const [{ data: pipelines, error: pErr }, { data: stages }, { data: deals }] = await Promise.all([
        ctx.supabase.from('pipelines').select('id, name, created_at').eq('account_id', ctx.accountId).order('created_at'),
        ctx.supabase
          .from('pipeline_stages')
          .select('id, pipeline_id, name, position, color, pipelines!inner(account_id)')
          .eq('pipelines.account_id', ctx.accountId)
          .order('position'),
        ctx.supabase
          .from('deals')
          .select('stage_id, value, status')
          .eq('account_id', ctx.accountId)
          .eq('status', 'open')
          .limit(50000),
      ]);
      if (pErr) throw new ToolError('Falha ao listar pipelines');

      const agg = new Map<string, { count: number; value: number }>();
      for (const d of deals ?? []) {
        const k = d.stage_id as string;
        const cur = agg.get(k) ?? { count: 0, value: 0 };
        cur.count += 1;
        cur.value += Number(d.value ?? 0);
        agg.set(k, cur);
      }

      return (pipelines ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        stages: (stages ?? [])
          .filter((s) => s.pipeline_id === p.id)
          .sort((a, b) => (a.position as number) - (b.position as number))
          .map((s) => ({
            id: s.id,
            name: s.name,
            position: s.position,
            color: s.color,
            open_deals: agg.get(s.id as string)?.count ?? 0,
            open_value: agg.get(s.id as string)?.value ?? 0,
          })),
      }));
    },
  }),

  defineTool({
    name: 'create_pipeline',
    title: 'Criar pipeline',
    description: 'Cria um pipeline (funil) de vendas, opcionalmente já com suas etapas na ordem enviada.',
    scope: 'pipelines:write',
    input: {
      name: z.string().min(1).max(120),
      stages: z
        .array(z.object({ name: z.string().min(1).max(120), color: colorField.optional() }))
        .max(30)
        .optional(),
    },
    run: async (args, ctx) => {
      const audit = await ctx.auditUserId();
      const { data: pipeline, error } = await ctx.supabase
        .from('pipelines')
        .insert({ account_id: ctx.accountId, user_id: audit, name: args.name })
        .select('id, name')
        .single();
      if (error || !pipeline) throw new ToolError('Falha ao criar o pipeline');

      const stages = args.stages ?? [];
      if (stages.length > 0) {
        const { error: sErr } = await ctx.supabase.from('pipeline_stages').insert(
          stages.map((s, i) => ({
            pipeline_id: pipeline.id,
            name: s.name,
            position: i,
            color: s.color ?? DEFAULT_STAGE_COLOR,
          })),
        );
        if (sErr) throw new ToolError('Pipeline criado, mas falhou ao criar as etapas');
      }
      return { id: pipeline.id, name: pipeline.name, stages: stages.length };
    },
  }),

  defineTool({
    name: 'update_pipeline',
    title: 'Renomear pipeline',
    description: 'Muda o nome de um pipeline.',
    scope: 'pipelines:write',
    input: { pipeline_id: uuid(), name: z.string().min(1).max(120) },
    run: async (args, ctx) => {
      await requirePipeline(ctx, args.pipeline_id);
      const { error } = await ctx.supabase
        .from('pipelines')
        .update({ name: args.name })
        .eq('id', args.pipeline_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError('Falha ao renomear o pipeline');
      return { id: args.pipeline_id, name: args.name };
    },
  }),

  defineTool({
    name: 'delete_pipeline',
    title: 'Excluir pipeline',
    description:
      'Exclui um pipeline inteiro, com suas etapas e negócios. Ação irreversível.',
    scope: 'pipelines:delete',
    destructive: true,
    input: { pipeline_id: uuid(), confirm: confirmField },
    run: async (args, ctx) => {
      await requirePipeline(ctx, args.pipeline_id);
      const { error } = await ctx.supabase
        .from('pipelines')
        .delete()
        .eq('id', args.pipeline_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError(`Não foi possível excluir: ${error.message}`);
      return { deleted: true, pipeline_id: args.pipeline_id };
    },
  }),

  defineTool({
    name: 'create_stage',
    title: 'Criar etapa',
    description: 'Cria uma etapa (coluna do Kanban) em um pipeline. Sem posição, entra no fim.',
    scope: 'pipelines:write',
    input: {
      pipeline_id: uuid(),
      name: z.string().min(1).max(120),
      color: colorField.optional(),
      position: z.number().int().min(0).optional(),
    },
    run: async (args, ctx) => {
      await requirePipeline(ctx, args.pipeline_id);
      let position = args.position;
      if (position === undefined) {
        const { data } = await ctx.supabase
          .from('pipeline_stages')
          .select('position')
          .eq('pipeline_id', args.pipeline_id)
          .order('position', { ascending: false })
          .limit(1);
        position = data && data[0] ? (data[0].position as number) + 1 : 0;
      }
      const { data, error } = await ctx.supabase
        .from('pipeline_stages')
        .insert({
          pipeline_id: args.pipeline_id,
          name: args.name,
          position,
          color: args.color ?? DEFAULT_STAGE_COLOR,
        })
        .select('id, name, position, color')
        .single();
      if (error || !data) throw new ToolError('Falha ao criar a etapa');
      return data;
    },
  }),

  defineTool({
    name: 'update_stage',
    title: 'Editar etapa',
    description: 'Muda nome, cor ou posição de uma etapa.',
    scope: 'pipelines:write',
    input: {
      stage_id: uuid(),
      name: z.string().min(1).max(120).optional(),
      color: colorField.optional(),
      position: z.number().int().min(0).optional(),
    },
    run: async (args, ctx) => {
      await requireStage(ctx, args.stage_id);
      const updates: Record<string, unknown> = {};
      if (args.name !== undefined) updates.name = args.name;
      if (args.color !== undefined) updates.color = args.color;
      if (args.position !== undefined) updates.position = args.position;
      if (Object.keys(updates).length === 0) throw new ToolError('Nada para alterar');
      const { error } = await ctx.supabase
        .from('pipeline_stages')
        .update(updates)
        .eq('id', args.stage_id);
      if (error) throw new ToolError('Falha ao editar a etapa');
      return requireStage(ctx, args.stage_id);
    },
  }),

  defineTool({
    name: 'delete_stage',
    title: 'Excluir etapa',
    description:
      'Exclui uma etapa. Se ela tiver negócios, informe move_to_stage_id (outra etapa do mesmo pipeline) para movê-los antes. Ação irreversível.',
    scope: 'pipelines:delete',
    destructive: true,
    input: {
      stage_id: uuid(),
      move_to_stage_id: uuid().optional(),
      confirm: confirmField,
    },
    run: async (args, ctx) => {
      const stage = await requireStage(ctx, args.stage_id);
      const { count } = await ctx.supabase
        .from('deals')
        .select('id', { count: 'exact', head: true })
        .eq('stage_id', args.stage_id)
        .eq('account_id', ctx.accountId);

      let moved = 0;
      if ((count ?? 0) > 0) {
        if (!args.move_to_stage_id) {
          throw new ToolError(
            `A etapa tem ${count} negócio(s). Informe move_to_stage_id para movê-los antes de excluir.`,
          );
        }
        if (args.move_to_stage_id === args.stage_id) {
          throw new ToolError('move_to_stage_id deve ser outra etapa');
        }
        const target = await requireStage(ctx, args.move_to_stage_id);
        if (target.pipeline_id !== stage.pipeline_id) {
          throw new ToolError('A etapa de destino precisa estar no mesmo pipeline');
        }
        const { error: mErr, count: movedCount } = await ctx.supabase
          .from('deals')
          .update({ stage_id: args.move_to_stage_id }, { count: 'exact' })
          .eq('stage_id', args.stage_id)
          .eq('account_id', ctx.accountId);
        if (mErr) throw new ToolError('Falha ao mover os negócios');
        moved = movedCount ?? 0;
      }

      const { error } = await ctx.supabase
        .from('pipeline_stages')
        .delete()
        .eq('id', args.stage_id);
      if (error) throw new ToolError(`Não foi possível excluir a etapa: ${error.message}`);
      return { deleted: true, stage_id: args.stage_id, deals_moved: moved };
    },
  }),

  defineTool({
    name: 'list_deals',
    title: 'Listar negócios',
    description:
      'Lista negócios (deals) do Kanban. Filtra por pipeline, etapa, status (open, won, lost), responsável ou contato.',
    scope: 'deals:read',
    readOnly: true,
    input: {
      pipeline_id: uuid().optional(),
      stage_id: uuid().optional(),
      status: z.string().max(30).optional().describe('Ex.: open, won, lost'),
      assigned_to: uuid().optional(),
      contact_id: uuid().optional(),
      limit: limitField(),
      offset: offsetField,
    },
    run: async (args, ctx) => {
      let query = ctx.supabase
        .from('deals')
        .select('*, contacts(id, name, phone)')
        .eq('account_id', ctx.accountId)
        .order('updated_at', { ascending: false })
        .range(args.offset, args.offset + args.limit - 1);
      if (args.pipeline_id) query = query.eq('pipeline_id', args.pipeline_id);
      if (args.stage_id) query = query.eq('stage_id', args.stage_id);
      if (args.status) query = query.eq('status', args.status);
      if (args.assigned_to) query = query.eq('assigned_to', args.assigned_to);
      if (args.contact_id) query = query.eq('contact_id', args.contact_id);
      const { data, error } = await query;
      if (error) throw new ToolError('Falha ao listar negócios');
      const rows = data ?? [];
      return {
        deals: rows,
        next_offset: rows.length === args.limit ? args.offset + args.limit : null,
      };
    },
  }),

  defineTool({
    name: 'get_deal',
    title: 'Ver negócio',
    description: 'Mostra um negócio com seu contato, pipeline e etapa.',
    scope: 'deals:read',
    readOnly: true,
    input: { deal_id: uuid() },
    run: async (args, ctx) => {
      const deal = await requireDeal(ctx, args.deal_id);
      const { data: contact } = deal.contact_id
        ? await ctx.supabase
            .from('contacts')
            .select('id, name, phone, email, company')
            .eq('id', deal.contact_id as string)
            .maybeSingle()
        : { data: null };
      return { ...deal, contact };
    },
  }),

  defineTool({
    name: 'create_deal',
    title: 'Criar negócio',
    description:
      'Cria um negócio em uma etapa do Kanban. Pode ligar a um contato e/ou conversa existentes.',
    scope: 'deals:write',
    input: {
      pipeline_id: uuid(),
      stage_id: uuid(),
      title: z.string().min(1).max(200),
      value: z.number().nonnegative().default(0),
      currency: z.string().length(3).default('BRL').describe('Código ISO de 3 letras'),
      contact_id: uuid().optional(),
      conversation_id: uuid().optional(),
      notes: z.string().max(5000).optional(),
      expected_close_date: dateField.optional(),
      assigned_to: uuid().optional(),
    },
    run: async (args, ctx) => {
      await requirePipeline(ctx, args.pipeline_id);
      const stage = await requireStage(ctx, args.stage_id);
      if (stage.pipeline_id !== args.pipeline_id) {
        throw new ToolError('A etapa não pertence a este pipeline');
      }
      const audit = await ctx.auditUserId();
      const { data, error } = await ctx.supabase
        .from('deals')
        .insert({
          account_id: ctx.accountId,
          user_id: audit,
          pipeline_id: args.pipeline_id,
          stage_id: args.stage_id,
          title: args.title,
          value: args.value,
          currency: args.currency,
          contact_id: args.contact_id ?? null,
          conversation_id: args.conversation_id ?? null,
          notes: args.notes ?? null,
          expected_close_date: args.expected_close_date ?? null,
          assigned_to: args.assigned_to ?? null,
          status: 'open',
        })
        .select('*')
        .single();
      if (error || !data) throw new ToolError('Falha ao criar o negócio');
      return data;
    },
  }),

  defineTool({
    name: 'update_deal',
    title: 'Editar negócio',
    description:
      'Edita título, valor, moeda, notas, data prevista, status (open, won, lost) ou responsável de um negócio. Para só mudar de etapa, use move_deal.',
    scope: 'deals:write',
    input: {
      deal_id: uuid(),
      title: z.string().min(1).max(200).optional(),
      value: z.number().nonnegative().optional(),
      currency: z.string().length(3).optional(),
      notes: z.string().max(5000).nullable().optional(),
      expected_close_date: dateField.nullable().optional(),
      status: z.enum(['open', 'won', 'lost']).optional(),
      assigned_to: uuid().nullable().optional(),
    },
    run: async (args, ctx) => {
      await requireDeal(ctx, args.deal_id);
      const updates: Record<string, unknown> = {};
      for (const k of ['title', 'value', 'currency', 'notes', 'expected_close_date', 'status', 'assigned_to'] as const) {
        if (args[k] !== undefined) updates[k] = args[k];
      }
      if (Object.keys(updates).length === 0) throw new ToolError('Nada para alterar');
      updates.updated_at = new Date().toISOString();
      const { error } = await ctx.supabase
        .from('deals')
        .update(updates)
        .eq('id', args.deal_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError('Falha ao editar o negócio');
      return requireDeal(ctx, args.deal_id);
    },
  }),

  defineTool({
    name: 'move_deal',
    title: 'Mover negócio de etapa',
    description: 'Move um negócio para outra etapa do mesmo pipeline (arrastar no Kanban).',
    scope: 'deals:write',
    input: { deal_id: uuid(), stage_id: uuid() },
    run: async (args, ctx) => {
      const deal = await requireDeal(ctx, args.deal_id);
      const stage = await requireStage(ctx, args.stage_id);
      if (stage.pipeline_id !== deal.pipeline_id) {
        throw new ToolError('A etapa de destino precisa estar no mesmo pipeline do negócio');
      }
      const { error } = await ctx.supabase
        .from('deals')
        .update({ stage_id: args.stage_id, updated_at: new Date().toISOString() })
        .eq('id', args.deal_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError('Falha ao mover o negócio');
      return { deal_id: args.deal_id, from_stage_id: deal.stage_id, to_stage_id: args.stage_id, stage_name: stage.name };
    },
  }),

  defineTool({
    name: 'delete_deal',
    title: 'Excluir negócio',
    description: 'Exclui um negócio. Ação irreversível.',
    scope: 'deals:delete',
    destructive: true,
    input: { deal_id: uuid(), confirm: confirmField },
    run: async (args, ctx) => {
      await requireDeal(ctx, args.deal_id);
      const { error } = await ctx.supabase
        .from('deals')
        .delete()
        .eq('id', args.deal_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError(`Não foi possível excluir: ${error.message}`);
      return { deleted: true, deal_id: args.deal_id };
    },
  }),
];
