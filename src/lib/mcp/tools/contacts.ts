// Ferramentas de contatos, tags e anotações.

import { z } from 'zod';

import {
  CONTACT_SELECT,
  findOrCreateContact,
  getContactById,
  serializeContact,
  setContactTags,
} from '@/lib/api/v1/contacts';
import { resolveImportTagIds } from '@/lib/contacts/resolve-import-tags';
import { capStr, validEmail, strArray } from '@/lib/api-validate';
import {
  confirmField,
  defineTool,
  limitField,
  offsetField,
  sanitizeSearch,
  ToolError,
  uuid,
  type AnyTool,
} from '@/lib/mcp/core';

const tagsField = z
  .array(z.string().min(1).max(80))
  .max(50)
  .describe('Nomes das tags. Substitui todas as tags atuais do contato. Tags inexistentes são criadas.');

export const contactTools: AnyTool[] = [
  defineTool({
    name: 'list_contacts',
    title: 'Listar contatos',
    description:
      'Lista contatos da conta. Aceita busca por nome, telefone ou e-mail e filtro por tag.',
    scope: 'contacts:read',
    readOnly: true,
    input: {
      search: z.string().max(100).optional().describe('Texto para buscar em nome, telefone ou e-mail'),
      tag_id: uuid().optional().describe('Filtrar por ID de tag'),
      limit: limitField(),
      offset: offsetField,
    },
    run: async (args, ctx) => {
      let query = ctx.supabase
        .from('contacts')
        .select(CONTACT_SELECT)
        .eq('account_id', ctx.accountId)
        .order('updated_at', { ascending: false })
        .range(args.offset, args.offset + args.limit - 1);

      if (args.search) {
        const term = sanitizeSearch(args.search);
        if (term) {
          query = query.or(
            `name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`,
          );
        }
      }

      if (args.tag_id) {
        const { data: links, error } = await ctx.supabase
          .from('contact_tags')
          .select('contact_id')
          .eq('tag_id', args.tag_id)
          .limit(5000);
        if (error) throw new ToolError('Falha ao filtrar por tag');
        const ids = (links ?? []).map((l) => l.contact_id as string);
        if (ids.length === 0) return { contacts: [], next_offset: null };
        query = query.in('id', ids);
      }

      const { data, error } = await query;
      if (error) throw new ToolError('Falha ao listar contatos');
      const rows = (data ?? []).map((r) => serializeContact(r as Record<string, unknown>));
      return {
        contacts: rows,
        next_offset: rows.length === args.limit ? args.offset + args.limit : null,
      };
    },
  }),

  defineTool({
    name: 'get_contact',
    title: 'Ver contato',
    description:
      'Mostra um contato com suas tags, campos personalizados e as 20 anotações mais recentes.',
    scope: 'contacts:read',
    readOnly: true,
    input: { contact_id: uuid() },
    run: async (args, ctx) => {
      const contact = await getContactById(ctx.supabase, ctx.accountId, args.contact_id);
      if (!contact) throw new ToolError('Contato não encontrado');

      const [{ data: notes }, { data: custom }] = await Promise.all([
        ctx.supabase
          .from('contact_notes')
          .select('id, note_text, user_id, created_at')
          .eq('contact_id', args.contact_id)
          .eq('account_id', ctx.accountId)
          .order('created_at', { ascending: false })
          .limit(20),
        ctx.supabase
          .from('contact_custom_values')
          .select('value, custom_fields(field_name, field_type)')
          .eq('contact_id', args.contact_id),
      ]);

      return {
        ...contact,
        notes: notes ?? [],
        custom_fields: (custom ?? []).map((c) => ({
          field: (c as { custom_fields?: { field_name?: string } }).custom_fields?.field_name ?? null,
          value: (c as { value?: string | null }).value ?? null,
        })),
      };
    },
  }),

  defineTool({
    name: 'create_contact',
    title: 'Criar contato',
    description:
      'Cria um contato pelo telefone (E.164, ex.: +14155550123). Se já existir um contato com esse telefone, devolve o existente.',
    scope: 'contacts:write',
    input: {
      phone: z.string().min(5).max(30).describe('Telefone em E.164, ex.: +5511999999999'),
      name: z.string().max(200).optional(),
      email: z.string().max(200).optional(),
      company: z.string().max(200).optional(),
      tags: tagsField.optional(),
    },
    run: async (args, ctx) => {
      const audit = await ctx.auditUserId();
      const email = args.email ? validEmail(args.email) : null;
      if (args.email && !email) throw new ToolError("'email' inválido");

      const { id, created } = await findOrCreateContact(ctx.supabase, ctx.accountId, audit, {
        phone: args.phone,
        name: args.name ?? null,
        email: email || null,
        company: args.company ?? null,
      });
      if (args.tags) {
        await setContactTags(ctx.supabase, ctx.accountId, audit, id, args.tags);
      }
      const contact = await getContactById(ctx.supabase, ctx.accountId, id);
      return { created, contact };
    },
  }),

  defineTool({
    name: 'update_contact',
    title: 'Editar contato',
    description:
      'Edita nome, e-mail, empresa e/ou tags de um contato. Envie só os campos que quer mudar; null limpa o campo.',
    scope: 'contacts:write',
    input: {
      contact_id: uuid(),
      name: z.string().max(200).nullable().optional(),
      email: z.string().max(200).nullable().optional(),
      company: z.string().max(200).nullable().optional(),
      tags: tagsField.optional(),
    },
    run: async (args, ctx) => {
      const existing = await getContactById(ctx.supabase, ctx.accountId, args.contact_id);
      if (!existing) throw new ToolError('Contato não encontrado');

      const updates: Record<string, unknown> = {};
      if (args.name !== undefined) updates.name = args.name === null ? null : capStr(args.name, 200) ?? '';
      if (args.company !== undefined) updates.company = args.company === null ? null : capStr(args.company, 200) ?? '';
      if (args.email !== undefined) {
        if (args.email === null || args.email === '') {
          updates.email = null;
        } else {
          const valid = validEmail(args.email);
          if (!valid) throw new ToolError("'email' inválido");
          updates.email = valid;
        }
      }

      if (Object.keys(updates).length > 0) {
        updates.updated_at = new Date().toISOString();
        const { error } = await ctx.supabase
          .from('contacts')
          .update(updates)
          .eq('id', args.contact_id)
          .eq('account_id', ctx.accountId);
        if (error) throw new ToolError('Falha ao atualizar contato');
      }

      if (args.tags !== undefined) {
        const audit = await ctx.auditUserId();
        await setContactTags(
          ctx.supabase,
          ctx.accountId,
          audit,
          args.contact_id,
          strArray(args.tags, 50, 80) ?? [],
        );
      }

      return getContactById(ctx.supabase, ctx.accountId, args.contact_id);
    },
  }),

  defineTool({
    name: 'delete_contact',
    title: 'Excluir contato',
    description:
      'Exclui um contato. Conversas, mensagens e negócios ligados a ele também podem ser apagados pelo banco. Ação irreversível.',
    scope: 'contacts:delete',
    destructive: true,
    input: { contact_id: uuid(), confirm: confirmField },
    run: async (args, ctx) => {
      const existing = await getContactById(ctx.supabase, ctx.accountId, args.contact_id);
      if (!existing) throw new ToolError('Contato não encontrado');
      const { error } = await ctx.supabase
        .from('contacts')
        .delete()
        .eq('id', args.contact_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError(`Não foi possível excluir: ${error.message}`);
      return { deleted: true, contact_id: args.contact_id };
    },
  }),

  defineTool({
    name: 'add_contact_note',
    title: 'Adicionar anotação',
    description: 'Adiciona uma anotação interna ao contato.',
    scope: 'contacts:write',
    input: {
      contact_id: uuid(),
      text: z.string().min(1).max(5000),
    },
    run: async (args, ctx) => {
      const existing = await getContactById(ctx.supabase, ctx.accountId, args.contact_id);
      if (!existing) throw new ToolError('Contato não encontrado');
      const audit = await ctx.auditUserId();
      const { data, error } = await ctx.supabase
        .from('contact_notes')
        .insert({
          account_id: ctx.accountId,
          contact_id: args.contact_id,
          user_id: audit,
          note_text: args.text,
        })
        .select('id, note_text, created_at')
        .single();
      if (error || !data) throw new ToolError('Falha ao salvar anotação');
      return data;
    },
  }),

  defineTool({
    name: 'list_tags',
    title: 'Listar tags',
    description: 'Lista as tags da conta com a quantidade de contatos em cada uma.',
    scope: 'tags:manage',
    readOnly: true,
    input: {},
    run: async (_args, ctx) => {
      const [{ data: tags, error }, { data: links }] = await Promise.all([
        ctx.supabase.from('tags').select('id, name, color').eq('account_id', ctx.accountId).order('name'),
        ctx.supabase.from('contact_tags').select('tag_id, tags!inner(account_id)').eq('tags.account_id', ctx.accountId).limit(50000),
      ]);
      if (error) throw new ToolError('Falha ao listar tags');
      const counts = new Map<string, number>();
      for (const l of links ?? []) {
        const id = l.tag_id as string;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      return (tags ?? []).map((t) => ({ ...t, contacts: counts.get(t.id as string) ?? 0 }));
    },
  }),

  defineTool({
    name: 'create_tag',
    title: 'Criar tag',
    description: 'Cria uma tag na conta. Se já existir (sem diferenciar maiúsculas), devolve a existente.',
    scope: 'tags:manage',
    input: { name: z.string().min(1).max(80) },
    run: async (args, ctx) => {
      const audit = await ctx.auditUserId();
      const { tagIdByKey } = await resolveImportTagIds(ctx.supabase, {
        accountId: ctx.accountId,
        userId: audit,
        tagNames: [args.name],
        canCreateTags: true,
      });
      const id = [...tagIdByKey.values()][0];
      if (!id) throw new ToolError('Não foi possível criar a tag');
      const { data } = await ctx.supabase.from('tags').select('id, name, color').eq('id', id).maybeSingle();
      return data ?? { id, name: args.name };
    },
  }),

  defineTool({
    name: 'delete_tag',
    title: 'Excluir tag',
    description: 'Exclui uma tag da conta. Ela é removida de todos os contatos. Ação irreversível.',
    scope: 'tags:manage',
    destructive: true,
    input: { tag_id: uuid(), confirm: confirmField },
    run: async (args, ctx) => {
      const { data: tag } = await ctx.supabase
        .from('tags')
        .select('id')
        .eq('id', args.tag_id)
        .eq('account_id', ctx.accountId)
        .maybeSingle();
      if (!tag) throw new ToolError('Tag não encontrada');
      const { error } = await ctx.supabase
        .from('tags')
        .delete()
        .eq('id', args.tag_id)
        .eq('account_id', ctx.accountId);
      if (error) throw new ToolError(`Não foi possível excluir a tag: ${error.message}`);
      return { deleted: true, tag_id: args.tag_id };
    },
  }),
];
