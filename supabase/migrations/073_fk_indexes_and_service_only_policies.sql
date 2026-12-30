-- 073: índices nas chaves estrangeiras sem cobertura e policies explícitas
-- nas tabelas acessadas só pelo service role.
--
-- 1. Índices: só melhoram joins e deletes em cascata. Não mudam resultados.
--    Usam IF NOT EXISTS, então são seguros de rodar de novo.
-- 2. Policies "deny all" para anon/authenticated: as tabelas já têm
--    REVOKE ALL desses papéis; a policy só torna a intenção explícita e
--    tira o alerta rls_enabled_no_policy. service_role ignora RLS, então o
--    comportamento não muda.
-- Não removemos índices sem uso: o contador é recente e pode haver
-- consultas que o alerta não enxerga.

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

-- Policies explícitas "deny all" para anon/authenticated (service_role ignora RLS).
CREATE POLICY api_rate_limits_service_only ON public.api_rate_limits FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY automation_pending_executions_service_only ON public.automation_pending_executions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY meta_ad_lookups_service_only ON public.meta_ad_lookups FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY meta_media_cache_service_only ON public.meta_media_cache FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY push_subscriptions_service_only ON public.push_subscriptions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY scheduled_notice_runs_service_only ON public.scheduled_notice_runs FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY scheduled_notices_service_only ON public.scheduled_notices FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
