-- ============================================================
-- 071_security_advisor_fixes
--
-- Reúne as 7 migrations aplicadas direto na produção em 29/12/2026, que
-- corrigiram os alertas do Security e do Performance Advisor mas não tinham
-- arquivo no repositório. Sem elas, um banco novo criado por estes arquivos
-- nasceria sem as correções.
--
-- Versões correspondentes em supabase_migrations.schema_migrations:
--   20261229163558 revoke_anon_execute_security_definer
--   20261229163605 fix_function_search_path
--   20261229163648 revoke_public_execute_security_definer
--   20261229165106 security_grants_and_rls_perf
--   20261229170325 split_modify_policies
--   20261229170359 move_vector_extension
--   20261229170722 fk_indexes_and_service_only_policies
--
-- Na produção atual não há nada a fazer. Idempotente: rodar de novo chega ao
-- mesmo estado.
-- ============================================================

-- ---------- 1. Funções SECURITY DEFINER: só quem precisa executa ----------
REVOKE EXECUTE ON FUNCTION public.redeem_invitation(TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.set_member_role(UUID, account_role_enum) FROM anon;
REVOKE EXECUTE ON FUNCTION public.remove_account_member(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION public.transfer_account_ownership(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_account_member(UUID, account_role_enum) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_ai_reply_slot(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_conversation_assigned() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.merge_duplicate_contacts() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.merge_duplicate_conversations() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.touch_presence(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_presence(TEXT) TO authenticated, service_role;

-- ---------- 2. search_path fixo ----------
DO $$
DECLARE
  fn RECORD;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        '_bcast_cols_for_status',
        'update_ai_configs_updated_at',
        'update_ai_knowledge_documents_updated_at',
        'update_meta_ads_config_updated_at',
        'update_updated_at_column'
      )
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public', fn.sig);
  END LOOP;
END
$$;

-- ---------- 3. auth.uid() avaliado uma vez por consulta ----------
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications FOR SELECT
  USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications FOR UPDATE
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS profiles_insert ON public.profiles;
CREATE POLICY profiles_insert ON public.profiles FOR INSERT
  WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT
  USING (((select auth.uid()) = user_id) OR is_account_member(account_id));
DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles FOR UPDATE
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- ---------- 4. Policies "_modify" separadas por comando ----------
-- Uma policy FOR ALL também valia no SELECT, somando à de leitura.
DROP POLICY IF EXISTS account_invitations_modify ON public.account_invitations;
DROP POLICY IF EXISTS account_invitations_insert ON public.account_invitations;
CREATE POLICY account_invitations_insert ON public.account_invitations FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'::account_role_enum));
DROP POLICY IF EXISTS account_invitations_update ON public.account_invitations;
CREATE POLICY account_invitations_update ON public.account_invitations FOR UPDATE
  USING (is_account_member(account_id, 'admin'::account_role_enum))
  WITH CHECK (is_account_member(account_id, 'admin'::account_role_enum));
DROP POLICY IF EXISTS account_invitations_delete ON public.account_invitations;
CREATE POLICY account_invitations_delete ON public.account_invitations FOR DELETE
  USING (is_account_member(account_id, 'admin'::account_role_enum));

DROP POLICY IF EXISTS automation_steps_modify ON public.automation_steps;
DROP POLICY IF EXISTS automation_steps_insert ON public.automation_steps;
CREATE POLICY automation_steps_insert ON public.automation_steps FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM automations a WHERE a.id = automation_steps.automation_id AND is_account_member(a.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS automation_steps_update ON public.automation_steps;
CREATE POLICY automation_steps_update ON public.automation_steps FOR UPDATE
  USING (EXISTS (SELECT 1 FROM automations a WHERE a.id = automation_steps.automation_id AND is_account_member(a.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM automations a WHERE a.id = automation_steps.automation_id AND is_account_member(a.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS automation_steps_delete ON public.automation_steps;
CREATE POLICY automation_steps_delete ON public.automation_steps FOR DELETE
  USING (EXISTS (SELECT 1 FROM automations a WHERE a.id = automation_steps.automation_id AND is_account_member(a.account_id, 'agent'::account_role_enum)));

DROP POLICY IF EXISTS broadcast_recipients_modify ON public.broadcast_recipients;
DROP POLICY IF EXISTS broadcast_recipients_insert ON public.broadcast_recipients;
CREATE POLICY broadcast_recipients_insert ON public.broadcast_recipients FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM broadcasts b WHERE b.id = broadcast_recipients.broadcast_id AND is_account_member(b.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS broadcast_recipients_update ON public.broadcast_recipients;
CREATE POLICY broadcast_recipients_update ON public.broadcast_recipients FOR UPDATE
  USING (EXISTS (SELECT 1 FROM broadcasts b WHERE b.id = broadcast_recipients.broadcast_id AND is_account_member(b.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM broadcasts b WHERE b.id = broadcast_recipients.broadcast_id AND is_account_member(b.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS broadcast_recipients_delete ON public.broadcast_recipients;
CREATE POLICY broadcast_recipients_delete ON public.broadcast_recipients FOR DELETE
  USING (EXISTS (SELECT 1 FROM broadcasts b WHERE b.id = broadcast_recipients.broadcast_id AND is_account_member(b.account_id, 'agent'::account_role_enum)));

DROP POLICY IF EXISTS contact_custom_values_modify ON public.contact_custom_values;
DROP POLICY IF EXISTS contact_custom_values_insert ON public.contact_custom_values;
CREATE POLICY contact_custom_values_insert ON public.contact_custom_values FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_custom_values.contact_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS contact_custom_values_update ON public.contact_custom_values;
CREATE POLICY contact_custom_values_update ON public.contact_custom_values FOR UPDATE
  USING (EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_custom_values.contact_id AND is_account_member(c.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_custom_values.contact_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS contact_custom_values_delete ON public.contact_custom_values;
CREATE POLICY contact_custom_values_delete ON public.contact_custom_values FOR DELETE
  USING (EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_custom_values.contact_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));

DROP POLICY IF EXISTS flow_nodes_modify ON public.flow_nodes;
DROP POLICY IF EXISTS flow_nodes_insert ON public.flow_nodes;
CREATE POLICY flow_nodes_insert ON public.flow_nodes FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS flow_nodes_update ON public.flow_nodes;
CREATE POLICY flow_nodes_update ON public.flow_nodes FOR UPDATE
  USING (EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS flow_nodes_delete ON public.flow_nodes;
CREATE POLICY flow_nodes_delete ON public.flow_nodes FOR DELETE
  USING (EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));

DROP POLICY IF EXISTS lead_form_blocks_modify ON public.lead_form_blocks;
DROP POLICY IF EXISTS lead_form_blocks_insert ON public.lead_form_blocks;
CREATE POLICY lead_form_blocks_insert ON public.lead_form_blocks FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM lead_forms f WHERE f.id = lead_form_blocks.form_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS lead_form_blocks_update ON public.lead_form_blocks;
CREATE POLICY lead_form_blocks_update ON public.lead_form_blocks FOR UPDATE
  USING (EXISTS (SELECT 1 FROM lead_forms f WHERE f.id = lead_form_blocks.form_id AND is_account_member(f.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM lead_forms f WHERE f.id = lead_form_blocks.form_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS lead_form_blocks_delete ON public.lead_form_blocks;
CREATE POLICY lead_form_blocks_delete ON public.lead_form_blocks FOR DELETE
  USING (EXISTS (SELECT 1 FROM lead_forms f WHERE f.id = lead_form_blocks.form_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));

DROP POLICY IF EXISTS lead_form_bookings_modify ON public.lead_form_bookings;
DROP POLICY IF EXISTS lead_form_bookings_insert ON public.lead_form_bookings;
CREATE POLICY lead_form_bookings_insert ON public.lead_form_bookings FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'::account_role_enum));
DROP POLICY IF EXISTS lead_form_bookings_update ON public.lead_form_bookings;
CREATE POLICY lead_form_bookings_update ON public.lead_form_bookings FOR UPDATE
  USING (is_account_member(account_id, 'agent'::account_role_enum))
  WITH CHECK (is_account_member(account_id, 'agent'::account_role_enum));
DROP POLICY IF EXISTS lead_form_bookings_delete ON public.lead_form_bookings;
CREATE POLICY lead_form_bookings_delete ON public.lead_form_bookings FOR DELETE
  USING (is_account_member(account_id, 'agent'::account_role_enum));

DROP POLICY IF EXISTS message_reactions_modify ON public.message_reactions;
DROP POLICY IF EXISTS message_reactions_insert ON public.message_reactions;
CREATE POLICY message_reactions_insert ON public.message_reactions FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = message_reactions.message_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS message_reactions_update ON public.message_reactions;
CREATE POLICY message_reactions_update ON public.message_reactions FOR UPDATE
  USING (EXISTS (SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = message_reactions.message_id AND is_account_member(c.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = message_reactions.message_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS message_reactions_delete ON public.message_reactions;
CREATE POLICY message_reactions_delete ON public.message_reactions FOR DELETE
  USING (EXISTS (SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = message_reactions.message_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));

DROP POLICY IF EXISTS messages_modify ON public.messages;
DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS messages_update ON public.messages;
CREATE POLICY messages_update ON public.messages FOR UPDATE
  USING (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
DROP POLICY IF EXISTS messages_delete ON public.messages;
CREATE POLICY messages_delete ON public.messages FOR DELETE
  USING (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));

DROP POLICY IF EXISTS pipeline_stages_modify ON public.pipeline_stages;
DROP POLICY IF EXISTS pipeline_stages_insert ON public.pipeline_stages;
CREATE POLICY pipeline_stages_insert ON public.pipeline_stages FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'::account_role_enum)));
DROP POLICY IF EXISTS pipeline_stages_update ON public.pipeline_stages;
CREATE POLICY pipeline_stages_update ON public.pipeline_stages FOR UPDATE
  USING (EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'::account_role_enum)));
DROP POLICY IF EXISTS pipeline_stages_delete ON public.pipeline_stages;
CREATE POLICY pipeline_stages_delete ON public.pipeline_stages FOR DELETE
  USING (EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'::account_role_enum)));

DROP POLICY IF EXISTS uazapi_sync_jobs_modify ON public.uazapi_sync_jobs;
DROP POLICY IF EXISTS uazapi_sync_jobs_insert ON public.uazapi_sync_jobs;
CREATE POLICY uazapi_sync_jobs_insert ON public.uazapi_sync_jobs FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'::account_role_enum));
DROP POLICY IF EXISTS uazapi_sync_jobs_update ON public.uazapi_sync_jobs;
CREATE POLICY uazapi_sync_jobs_update ON public.uazapi_sync_jobs FOR UPDATE
  USING (is_account_member(account_id, 'admin'::account_role_enum))
  WITH CHECK (is_account_member(account_id, 'admin'::account_role_enum));
DROP POLICY IF EXISTS uazapi_sync_jobs_delete ON public.uazapi_sync_jobs;
CREATE POLICY uazapi_sync_jobs_delete ON public.uazapi_sync_jobs FOR DELETE
  USING (is_account_member(account_id, 'admin'::account_role_enum));

-- ---------- 5. Extensão vector fora do schema public ----------
CREATE SCHEMA IF NOT EXISTS extensions;
ALTER EXTENSION vector SET SCHEMA extensions;
ALTER FUNCTION public.match_ai_knowledge_semantic(uuid, text, integer)
  SET search_path = public, extensions;

-- ---------- 6. Índices das chaves estrangeiras ----------
CREATE INDEX IF NOT EXISTS idx_account_invitations_accepted_by_user_id ON public.account_invitations (accepted_by_user_id);
CREATE INDEX IF NOT EXISTS idx_account_invitations_created_by_user_id ON public.account_invitations (created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_ai_configs_created_by ON public.ai_configs (created_by);
CREATE INDEX IF NOT EXISTS idx_ai_configs_handoff_agent_id ON public.ai_configs (handoff_agent_id);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_documents_created_by ON public.ai_knowledge_documents (created_by);
CREATE INDEX IF NOT EXISTS idx_ai_usage_log_conversation_id ON public.ai_usage_log (conversation_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_created_by ON public.api_keys (created_by);
CREATE INDEX IF NOT EXISTS idx_application_error_logs_user_id ON public.application_error_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_automation_logs_contact_id ON public.automation_logs (contact_id);
CREATE INDEX IF NOT EXISTS idx_automation_pending_executions_automation_id ON public.automation_pending_executions (automation_id);
CREATE INDEX IF NOT EXISTS idx_automation_pending_executions_contact_id ON public.automation_pending_executions (contact_id);
CREATE INDEX IF NOT EXISTS idx_automation_pending_executions_log_id ON public.automation_pending_executions (log_id);
CREATE INDEX IF NOT EXISTS idx_automation_pending_executions_parent_step_id ON public.automation_pending_executions (parent_step_id);
CREATE INDEX IF NOT EXISTS idx_automation_pending_executions_user_id ON public.automation_pending_executions (user_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_contact_id ON public.broadcast_recipients (contact_id);
CREATE INDEX IF NOT EXISTS idx_broadcasts_user_id ON public.broadcasts (user_id);
CREATE INDEX IF NOT EXISTS idx_contact_custom_values_custom_field_id ON public.contact_custom_values (custom_field_id);
CREATE INDEX IF NOT EXISTS idx_contact_notes_contact_id ON public.contact_notes (contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_notes_user_id ON public.contact_notes (user_id);
CREATE INDEX IF NOT EXISTS idx_custom_fields_user_id ON public.custom_fields (user_id);
CREATE INDEX IF NOT EXISTS idx_deals_contact_id ON public.deals (contact_id);
CREATE INDEX IF NOT EXISTS idx_deals_conversation_id ON public.deals (conversation_id);
CREATE INDEX IF NOT EXISTS idx_deals_user_id ON public.deals (user_id);
CREATE INDEX IF NOT EXISTS idx_flow_runs_contact_id ON public.flow_runs (contact_id);
CREATE INDEX IF NOT EXISTS idx_flow_runs_conversation_id ON public.flow_runs (conversation_id);
CREATE INDEX IF NOT EXISTS idx_flow_runs_last_prompt_message_id ON public.flow_runs (last_prompt_message_id);
CREATE INDEX IF NOT EXISTS idx_flow_runs_user_id ON public.flow_runs (user_id);
CREATE INDEX IF NOT EXISTS idx_lead_form_bookings_response_id ON public.lead_form_bookings (response_id);
CREATE INDEX IF NOT EXISTS idx_lead_form_responses_contact_id ON public.lead_form_responses (contact_id);
CREATE INDEX IF NOT EXISTS idx_lead_form_responses_deal_id ON public.lead_form_responses (deal_id);
CREATE INDEX IF NOT EXISTS idx_lead_forms_user_id ON public.lead_forms (user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_account_id ON public.notifications (account_id);
CREATE INDEX IF NOT EXISTS idx_notifications_actor_user_id ON public.notifications (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_contact_id ON public.notifications (contact_id);
CREATE INDEX IF NOT EXISTS idx_notifications_conversation_id ON public.notifications (conversation_id);
CREATE INDEX IF NOT EXISTS idx_pipelines_user_id ON public.pipelines (user_id);
CREATE INDEX IF NOT EXISTS idx_quick_replies_user_id ON public.quick_replies (user_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_notice_runs_account_id ON public.scheduled_notice_runs (account_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_notices_created_by ON public.scheduled_notices (created_by);
CREATE INDEX IF NOT EXISTS idx_tags_user_id ON public.tags (user_id);
CREATE INDEX IF NOT EXISTS idx_uazapi_config_user_id ON public.uazapi_config (user_id);
CREATE INDEX IF NOT EXISTS idx_uazapi_sync_jobs_user_id ON public.uazapi_sync_jobs (user_id);
CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_created_by ON public.webhook_endpoints (created_by);
CREATE INDEX IF NOT EXISTS idx_whatsapp_config_user_id ON public.whatsapp_config (user_id);

-- ---------- 7. Tabelas só do servidor ----------
-- Já não tinham policy (logo, sem acesso). A policy explícita documenta a
-- intenção e tira o alerta do Advisor.
DROP POLICY IF EXISTS api_rate_limits_service_only ON public.api_rate_limits;
CREATE POLICY api_rate_limits_service_only ON public.api_rate_limits FOR ALL
  TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS automation_pending_executions_service_only ON public.automation_pending_executions;
CREATE POLICY automation_pending_executions_service_only ON public.automation_pending_executions FOR ALL
  TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS meta_ad_lookups_service_only ON public.meta_ad_lookups;
CREATE POLICY meta_ad_lookups_service_only ON public.meta_ad_lookups FOR ALL
  TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS meta_media_cache_service_only ON public.meta_media_cache;
CREATE POLICY meta_media_cache_service_only ON public.meta_media_cache FOR ALL
  TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS push_subscriptions_service_only ON public.push_subscriptions;
CREATE POLICY push_subscriptions_service_only ON public.push_subscriptions FOR ALL
  TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS scheduled_notice_runs_service_only ON public.scheduled_notice_runs;
CREATE POLICY scheduled_notice_runs_service_only ON public.scheduled_notice_runs FOR ALL
  TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS scheduled_notices_service_only ON public.scheduled_notices;
CREATE POLICY scheduled_notices_service_only ON public.scheduled_notices FOR ALL
  TO anon, authenticated USING (false) WITH CHECK (false);
