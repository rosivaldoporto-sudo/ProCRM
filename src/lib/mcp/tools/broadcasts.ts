// Ferramentas de transmissões, respostas rápidas, formulários e relatórios.
// (Transmissões e respostas rápidas em um arquivo; formulários ficam aqui também.)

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
import {
  createBroadcast,
  deliverBroadcast,
} from '@/lib/whatsapp/broadcast-core';

const BROADCAST_FIELDS =
  'id, name, template_name, template_language, status, total_recipients, sent_count, delivered_count, read_count, replied_count, failed_count, scheduled_at, created_at, updated_at';

export const broadcastTools: AnyTool[] = [
  defineTool({
    name: 'list_broadcasts',
    title: 'Listar transmissões',
    description: 'Lista as transmissões (campanhas) com status e contadores de entrega.',
    scope: 'broadcasts:read',
    readOnly: true,
    input: { limit: limitField(), offset: offsetField },
    run: async (args, ctx) => {
      const { data, error } = await ctx.supabase
        .from('broadcasts')
        .select(BROADCAST_FIELDS)
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: false })
        .range(args.offset, args.offset + args.limit - 1);
      if (error) throw new ToolError('Falha ao listar transmissões');
      return data ?? [];
    },
  }),

  defineTool({
    name: 'get_broadcast',
    title: 'Ver transmissão',
    description: 'Mostra uma transmissão com o andamento do envio e os contadores de entrega, leitura e falha.',
    scope: 'broadcasts:read',
    readOnly: true,
    input: { broadcast_id: uuid() },
    run: async (args, ctx) => {
      const { data, error } = await ctx.supabase
        .from('broadcasts')
        .select(BROADCAST_FIELDS)
        .eq('id', args.broadcast_id)
        .eq('account_id', ctx.accountId)
        .maybeSingle();
      if (error) throw new ToolError('Falha ao buscar a transmissão');
      if (!data) throw new ToolError('Transmissão não encontrada');
      return data;
    },
  }),

  defineTool({
    name: 'send_broadcast',
    title: 'Lançar transmissão',
    description:
      'Dispara um modelo aprovado do WhatsApp para até 1000 destinatários. Envio real e em massa: só use com confirmação explícita do usuário.',
    scope: 'broadcasts:send',
    destructive: true,
    input: {
      name: z.string().max(200).optional(),
      template_name: z.string().min(1).describe('Nome do modelo aprovado na Meta'),
      template_language: z.string().default('en_US'),
      recipients: z
        .array(
          z.object({
            to: z.string().min(5).max(30).describe('Telefone em E.164'),
            params: z.array(z.string()).optional().describe('Variáveis do modelo, em ordem'),
          }),
        )
        .min(1)
        .max(1000),
      confirm: confirmField,
    },
    run: async (args, ctx: McpCtx) => {
      const audit = await ctx.auditUserId();
      const plan = await createBroadcast(ctx.supabase, ctx.accountId, audit, {
        name: args.name ?? null,
        templateName: args.template_name,
        templateLanguage: args.template_language,
        recipients: args.recipients,
      });
      ctx.background(() => deliverBroadcast(ctx.supabase, plan));
      return {
        broadcast_id: plan.broadcastId,
        status: 'sending',
        total_recipients: plan.planned.length,
        rejected: plan.rejected,
      };
    },
  }),
];

export const quickReplyTools: AnyTool[] = [
  defineTool({
    name: 'list_quick_replies',
    title: 'Listar respostas rápidas',
    description: 'Lista as respostas rápidas (atalhos de texto) da conta.',
    scope: 'quick_replies:read',
    readOnly: true,
    input: {},
    run: async (_args, ctx) => {
      const { data, error } = await ctx.supabase
        .from('quick_replies')
        .select('id, title, kind, content_text, interactive_payload, updated_at')
        .eq('account_id', ctx.accountId)
        .order('title');
      if (error) throw new ToolError('Falha ao listar respostas rápidas');
      return data ?? [];
    },
  }),

  defineTool({
    name: 'create_quick_reply',
    title: 'Criar resposta rápida',
    description: 'Cria uma resposta rápida de texto. Respostas interativas (botões/listas) não são criadas por aqui.',
    scope: 'quick_replies:write',
    input: {
      title: z.string().min(1).max(120),
      content_text: z.string().min(1).max(4096),
    },
    run: async (args, ctx) => {
      const audit = await ctx.auditUserId();
      const { data, error } = await ctx.supabase
        .from('quick_replies')
        .insert({
          account_id: ctx.accountId,
          user_id: audit,
          title: args.title,
          kind: 'text',
          content_text: args.content_text,
        })
        .select('id, title, kind, content_text')
        .single();
      if (error || !data) throw new ToolError('Falha ao criar a resposta rápida');
      return data;
    },
  }),

  defineTool({
    name: 'update_quick_reply',
    title: 'Editar resposta rápida',
    description: 'Muda o título ou o texto de uma resposta rápida de texto.',
    scope: 'quick_replies:write',
    input: {
      quick_reply_id: uuid(),
      title: z.string().min(1).max(120).optional(),
      content_text: z.string().min(1).max(4096).optional(),
    },
    run: async (args, ctx) => {
      const { data: existing } = await ctx.supabase
        .from('quick_replies')
        .select('id, kind')
        .eq('id', args.quick_reply_id)
        .eq('account_id', ctx.accountId)
        .maybeSingle();
      if (!existing) throw new ToolError('Resposta rápida não encontrada');
      if (existing.kind !== 'text' && args.content_text !== undefined) {
        throw new ToolError('Só respostas de texto podem ter o texto alterado por aqui');
      }
      const updates: Record<string, unknown> = {};
      if (args.title !== undefined) updates.title = args.title;
      if (args.content_text !== undefined) updates.content_text = args.content_text;
      if (Object.keys(updates).length === 0) throw new ToolError('Nada para alterar');
      updates.updated_at = new Date().toISOString();
      const { error } = await ctx.supabase
        .from('quick_replies')
        .update(updates)
        .eq('id', args.quick_reply_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError('Falha ao editar a resposta rápida');
      return { quick_reply_id: args.quick_reply_id, ...updates };
    },
  }),

  defineTool({
    name: 'delete_quick_reply',
    title: 'Excluir resposta rápida',
    description: 'Exclui uma resposta rápida. Ação irreversível.',
    scope: 'quick_replies:delete',
    destructive: true,
    input: { quick_reply_id: uuid(), confirm: confirmField },
    run: async (args, ctx) => {
      const { error } = await ctx.supabase
        .from('quick_replies')
        .delete()
        .eq('id', args.quick_reply_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError(`Não foi possível excluir: ${error.message}`);
      return { deleted: true, quick_reply_id: args.quick_reply_id };
    },
  }),
];

export const leadFormTools: AnyTool[] = [
  defineTool({
    name: 'list_lead_forms',
    title: 'Listar formulários de captação',
    description: 'Lista os formulários de captação (lead forms) com visualizações, respostas, qualificados e agendamentos.',
    scope: 'lead_forms:read',
    readOnly: true,
    input: {},
    run: async (_args, ctx) => {
      const { data, error } = await ctx.supabase
        .from('lead_forms')
        .select('id, name, slug, status, view_count, response_count, qualified_count, booked_count, created_at, updated_at')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: false });
      if (error) throw new ToolError('Falha ao listar formulários');
      return data ?? [];
    },
  }),
];
