// Ferramentas de automações (regras simples) e flows (fluxos com nós).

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

async function requireAutomation(ctx: McpCtx, id: string) {
  const { data, error } = await ctx.supabase
    .from('automations')
    .select('*')
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .maybeSingle();
  if (error) throw new ToolError('Falha ao buscar a automação');
  if (!data) throw new ToolError('Automação não encontrada');
  return data as Record<string, unknown> & { id: string };
}

async function requireFlow(ctx: McpCtx, id: string) {
  const { data, error } = await ctx.supabase
    .from('flows')
    .select('*')
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .maybeSingle();
  if (error) throw new ToolError('Falha ao buscar o flow');
  if (!data) throw new ToolError('Flow não encontrado');
  return data as Record<string, unknown> & { id: string };
}

export const automationTools: AnyTool[] = [
  defineTool({
    name: 'list_automations',
    title: 'Listar automações',
    description: 'Lista as automações da conta com estado (ativa ou não), gatilho e quantidade de execuções.',
    scope: 'automations:read',
    readOnly: true,
    input: { limit: limitField(), offset: offsetField },
    run: async (args, ctx) => {
      const { data, error } = await ctx.supabase
        .from('automations')
        .select('id, name, description, trigger_type, trigger_config, is_active, execution_count, last_executed_at, updated_at')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: false })
        .range(args.offset, args.offset + args.limit - 1);
      if (error) throw new ToolError('Falha ao listar automações');
      return data ?? [];
    },
  }),

  defineTool({
    name: 'get_automation',
    title: 'Ver automação',
    description: 'Mostra uma automação com seu gatilho e os passos (ações) em ordem.',
    scope: 'automations:read',
    readOnly: true,
    input: { automation_id: uuid() },
    run: async (args, ctx) => {
      const automation = await requireAutomation(ctx, args.automation_id);
      const { data: steps } = await ctx.supabase
        .from('automation_steps')
        .select('*')
        .eq('automation_id', args.automation_id);
      return { ...automation, steps: steps ?? [] };
    },
  }),

  defineTool({
    name: 'set_automation_active',
    title: 'Ativar ou desativar automação',
    description: 'Liga ou desliga uma automação. Desligada, ela deixa de disparar.',
    scope: 'automations:write',
    input: { automation_id: uuid(), is_active: z.boolean() },
    run: async (args, ctx) => {
      await requireAutomation(ctx, args.automation_id);
      const { error } = await ctx.supabase
        .from('automations')
        .update({ is_active: args.is_active, updated_at: new Date().toISOString() })
        .eq('id', args.automation_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError('Falha ao alterar a automação');
      return { automation_id: args.automation_id, is_active: args.is_active };
    },
  }),

  defineTool({
    name: 'update_automation',
    title: 'Editar automação',
    description: 'Muda o nome ou a descrição de uma automação.',
    scope: 'automations:write',
    input: {
      automation_id: uuid(),
      name: z.string().min(1).max(200).optional(),
      description: z.string().max(2000).nullable().optional(),
    },
    run: async (args, ctx) => {
      await requireAutomation(ctx, args.automation_id);
      const updates: Record<string, unknown> = {};
      if (args.name !== undefined) updates.name = args.name;
      if (args.description !== undefined) updates.description = args.description;
      if (Object.keys(updates).length === 0) throw new ToolError('Nada para alterar');
      updates.updated_at = new Date().toISOString();
      const { error } = await ctx.supabase
        .from('automations')
        .update(updates)
        .eq('id', args.automation_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError('Falha ao editar a automação');
      return requireAutomation(ctx, args.automation_id);
    },
  }),

  defineTool({
    name: 'delete_automation',
    title: 'Excluir automação',
    description: 'Exclui uma automação e seus passos. Ação irreversível.',
    scope: 'automations:delete',
    destructive: true,
    input: { automation_id: uuid(), confirm: confirmField },
    run: async (args, ctx) => {
      await requireAutomation(ctx, args.automation_id);
      const { error } = await ctx.supabase
        .from('automations')
        .delete()
        .eq('id', args.automation_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError(`Não foi possível excluir: ${error.message}`);
      return { deleted: true, automation_id: args.automation_id };
    },
  }),

  defineTool({
    name: 'list_flows',
    title: 'Listar flows',
    description: 'Lista os flows (fluxos de conversa com nós) da conta, com estado e execuções.',
    scope: 'flows:read',
    readOnly: true,
    input: { limit: limitField(), offset: offsetField },
    run: async (args, ctx) => {
      const { data, error } = await ctx.supabase
        .from('flows')
        .select('id, name, description, status, trigger_type, trigger_config, execution_count, last_executed_at, updated_at')
        .eq('account_id', ctx.accountId)
        .order('updated_at', { ascending: false })
        .range(args.offset, args.offset + args.limit - 1);
      if (error) throw new ToolError('Falha ao listar flows');
      return data ?? [];
    },
  }),

  defineTool({
    name: 'get_flow',
    title: 'Ver flow',
    description: 'Mostra um flow com seus nós.',
    scope: 'flows:read',
    readOnly: true,
    input: { flow_id: uuid() },
    run: async (args, ctx) => {
      const flow = await requireFlow(ctx, args.flow_id);
      const { data: nodes } = await ctx.supabase
        .from('flow_nodes')
        .select('*')
        .eq('flow_id', args.flow_id);
      return { ...flow, nodes: nodes ?? [] };
    },
  }),

  defineTool({
    name: 'delete_flow',
    title: 'Excluir flow',
    description: 'Exclui um flow, seus nós e o histórico de execuções. Ação irreversível.',
    scope: 'flows:delete',
    destructive: true,
    input: { flow_id: uuid(), confirm: confirmField },
    run: async (args, ctx) => {
      await requireFlow(ctx, args.flow_id);
      const { error } = await ctx.supabase
        .from('flows')
        .delete()
        .eq('id', args.flow_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError(`Não foi possível excluir: ${error.message}`);
      return { deleted: true, flow_id: args.flow_id };
    },
  }),
];
