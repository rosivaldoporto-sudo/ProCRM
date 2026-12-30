// Ferramentas de conversas, mensagens e envio no WhatsApp.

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
import { resolveConversationByPhone } from '@/lib/whatsapp/resolve-conversation';
import {
  sendMessageToConversation,
  validateSendMessageParams,
  SendMessageError,
} from '@/lib/whatsapp/send-message';

const CONVERSATION_SELECT =
  '*, contacts(id, phone, name, email, company)';

/** Garante que a conversa existe e pertence à conta. */
async function requireConversation(ctx: McpCtx, id: string) {
  const { data, error } = await ctx.supabase
    .from('conversations')
    .select(CONVERSATION_SELECT)
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .maybeSingle();
  if (error) throw new ToolError('Falha ao buscar a conversa');
  if (!data) throw new ToolError('Conversa não encontrada');
  return data as Record<string, unknown>;
}

const statusField = z
  .enum(['open', 'pending', 'closed'])
  .describe('Status: open (aberta), pending (pendente) ou closed (encerrada)');

export const conversationTools: AnyTool[] = [
  defineTool({
    name: 'list_conversations',
    title: 'Listar conversas',
    description:
      'Lista conversas da conta, da mais recente para a mais antiga. Filtra por status e por contato.',
    scope: 'conversations:read',
    readOnly: true,
    input: {
      status: statusField.optional(),
      contact_id: uuid().optional(),
      limit: limitField(),
      offset: offsetField,
    },
    run: async (args, ctx) => {
      let query = ctx.supabase
        .from('conversations')
        .select(CONVERSATION_SELECT)
        .eq('account_id', ctx.accountId)
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .range(args.offset, args.offset + args.limit - 1);
      if (args.status) query = query.eq('status', args.status);
      if (args.contact_id) query = query.eq('contact_id', args.contact_id);

      const { data, error } = await query;
      if (error) throw new ToolError('Falha ao listar conversas');
      const rows = data ?? [];
      return {
        conversations: rows,
        next_offset: rows.length === args.limit ? args.offset + args.limit : null,
      };
    },
  }),

  defineTool({
    name: 'get_conversation',
    title: 'Ver conversa',
    description: 'Mostra uma conversa com o contato e o estado da IA e do responsável.',
    scope: 'conversations:read',
    readOnly: true,
    input: { conversation_id: uuid() },
    run: async (args, ctx) => requireConversation(ctx, args.conversation_id),
  }),

  defineTool({
    name: 'list_messages',
    title: 'Listar mensagens',
    description:
      'Lista as mensagens de uma conversa, da mais recente para a mais antiga. Use "before" (ISO 8601) para voltar no histórico.',
    scope: 'messages:read',
    readOnly: true,
    input: {
      conversation_id: uuid(),
      limit: limitField(200, 50),
      before: z.string().datetime().optional().describe('Só mensagens anteriores a esta data/hora'),
    },
    run: async (args, ctx) => {
      await requireConversation(ctx, args.conversation_id);
      let query = ctx.supabase
        .from('messages')
        .select(
          'id, sender_type, content_type, content_text, media_url, template_name, status, message_id, reply_to_message_id, ai_generated, created_at',
        )
        .eq('conversation_id', args.conversation_id)
        .order('created_at', { ascending: false })
        .limit(args.limit);
      if (args.before) query = query.lt('created_at', args.before);
      const { data, error } = await query;
      if (error) throw new ToolError('Falha ao listar mensagens');
      return data ?? [];
    },
  }),

  defineTool({
    name: 'send_message',
    title: 'Enviar mensagem no WhatsApp',
    description:
      'Envia uma mensagem no WhatsApp para um número. Cria o contato e a conversa se não existirem. Tipos: text, template, image, video, document, audio. Envio real ao cliente.',
    scope: 'messages:send',
    input: {
      to: z.string().min(5).max(30).describe('Telefone em E.164, ex.: +5511999999999'),
      type: z
        .enum(['text', 'template', 'image', 'video', 'document', 'audio'])
        .default('text'),
      text: z.string().max(4096).optional().describe('Texto, ou legenda para mídia'),
      media_url: z.string().url().optional().describe('Obrigatório para image, video, document e audio'),
      filename: z.string().max(200).optional(),
      template: z
        .object({
          name: z.string(),
          language: z.string().describe('Código do idioma do modelo, ex.: pt_BR ou en_US'),
          params: z
            .union([z.array(z.string()), z.record(z.string(), z.unknown())])
            .optional()
            .describe('Lista posicional ou objeto estruturado (header/body/buttons)'),
        })
        .optional()
        .describe('Obrigatório quando type=template'),
      reply_to_message_id: uuid().optional(),
      name: z.string().max(200).optional().describe('Nome do contato, se for criado agora'),
    },
    run: async (args, ctx) => {
      const tpl = args.template;
      const templateParams = Array.isArray(tpl?.params)
        ? (tpl!.params as string[])
        : undefined;
      const templateMessageParams =
        tpl?.params && !Array.isArray(tpl.params) ? tpl.params : undefined;

      try {
        validateSendMessageParams({
          messageType: args.type,
          contentText: args.text ?? null,
          mediaUrl: args.media_url ?? null,
          filename: args.filename ?? null,
          templateName: tpl?.name ?? null,
          templateLanguage: tpl?.language ?? null,
          templateParams,
          templateMessageParams,
          interactivePayload: null,
        });

        const resolved = await resolveConversationByPhone(
          ctx.supabase,
          ctx.accountId,
          args.to,
          args.name?.trim() || null,
        );

        const result = await sendMessageToConversation(ctx.supabase, ctx.accountId, {
          conversationId: resolved.conversationId,
          messageType: args.type,
          contentText: args.text ?? null,
          mediaUrl: args.media_url ?? null,
          filename: args.filename ?? null,
          templateName: tpl?.name ?? null,
          templateLanguage: tpl?.language ?? null,
          templateParams,
          templateMessageParams,
          interactivePayload: null,
          replyToMessageId: args.reply_to_message_id ?? null,
        });

        return {
          message_id: result.messageId,
          whatsapp_message_id: result.whatsappMessageId,
          conversation_id: resolved.conversationId,
          contact_id: resolved.contactId,
          contact_created: resolved.contactCreated,
        };
      } catch (err) {
        if (err instanceof SendMessageError) throw new ToolError(err.message);
        throw err;
      }
    },
  }),

  defineTool({
    name: 'update_conversation',
    title: 'Editar conversa',
    description:
      'Muda o status da conversa, o responsável (agente) ou liga/desliga a resposta automática da IA nela.',
    scope: 'conversations:write',
    input: {
      conversation_id: uuid(),
      status: statusField.optional(),
      assigned_agent_id: uuid().nullable().optional().describe('ID do agente responsável; null remove'),
      ai_autoreply_disabled: z.boolean().optional().describe('true desliga a resposta automática da IA nesta conversa'),
    },
    run: async (args, ctx) => {
      await requireConversation(ctx, args.conversation_id);
      const updates: Record<string, unknown> = {};
      if (args.status !== undefined) updates.status = args.status;
      if (args.assigned_agent_id !== undefined) updates.assigned_agent_id = args.assigned_agent_id;
      if (args.ai_autoreply_disabled !== undefined) updates.ai_autoreply_disabled = args.ai_autoreply_disabled;
      if (Object.keys(updates).length === 0) throw new ToolError('Nada para alterar');
      updates.updated_at = new Date().toISOString();
      const { error } = await ctx.supabase
        .from('conversations')
        .update(updates)
        .eq('id', args.conversation_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError('Falha ao atualizar a conversa');
      return requireConversation(ctx, args.conversation_id);
    },
  }),

  defineTool({
    name: 'mark_conversation_read',
    title: 'Marcar conversa como lida',
    description: 'Zera o contador de não lidas da conversa.',
    scope: 'conversations:write',
    input: { conversation_id: uuid() },
    run: async (args, ctx) => {
      await requireConversation(ctx, args.conversation_id);
      const { error } = await ctx.supabase
        .from('conversations')
        .update({ unread_count: 0 })
        .eq('id', args.conversation_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError('Falha ao marcar como lida');
      return { conversation_id: args.conversation_id, unread_count: 0 };
    },
  }),

  defineTool({
    name: 'delete_conversation',
    title: 'Excluir conversa',
    description:
      'Exclui uma conversa e todo o seu histórico de mensagens. O contato não é apagado. Ação irreversível.',
    scope: 'conversations:delete',
    destructive: true,
    input: { conversation_id: uuid(), confirm: confirmField },
    run: async (args, ctx) => {
      await requireConversation(ctx, args.conversation_id);
      const { error } = await ctx.supabase
        .from('conversations')
        .delete()
        .eq('id', args.conversation_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError(`Não foi possível excluir: ${error.message}`);
      return { deleted: true, conversation_id: args.conversation_id };
    },
  }),
];
