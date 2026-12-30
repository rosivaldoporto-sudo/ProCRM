-- 071: mesma correção da 070 para as tabelas que ainda tinham uma policy
-- *_modify (ALL) sobreposta à *_select (SELECT). Cada escrita passa a ter
-- uma policy própria (INSERT/UPDATE/DELETE); a leitura continua na *_select.
-- Os critérios de acesso são exatamente os da *_modify original.

-- flow_nodes (agent, via flows)
DROP POLICY IF EXISTS flow_nodes_modify ON public.flow_nodes;
CREATE POLICY flow_nodes_insert ON public.flow_nodes FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));
CREATE POLICY flow_nodes_update ON public.flow_nodes FOR UPDATE
  USING (EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));
CREATE POLICY flow_nodes_delete ON public.flow_nodes FOR DELETE
  USING (EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));

-- lead_form_blocks (agent, via lead_forms)
DROP POLICY IF EXISTS lead_form_blocks_modify ON public.lead_form_blocks;
CREATE POLICY lead_form_blocks_insert ON public.lead_form_blocks FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM lead_forms f WHERE f.id = lead_form_blocks.form_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));
CREATE POLICY lead_form_blocks_update ON public.lead_form_blocks FOR UPDATE
  USING (EXISTS (SELECT 1 FROM lead_forms f WHERE f.id = lead_form_blocks.form_id AND is_account_member(f.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM lead_forms f WHERE f.id = lead_form_blocks.form_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));
CREATE POLICY lead_form_blocks_delete ON public.lead_form_blocks FOR DELETE
  USING (EXISTS (SELECT 1 FROM lead_forms f WHERE f.id = lead_form_blocks.form_id AND is_account_member(f.account_id, 'agent'::account_role_enum)));

-- lead_form_bookings (agent)
DROP POLICY IF EXISTS lead_form_bookings_modify ON public.lead_form_bookings;
CREATE POLICY lead_form_bookings_insert ON public.lead_form_bookings FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'::account_role_enum));
CREATE POLICY lead_form_bookings_update ON public.lead_form_bookings FOR UPDATE
  USING (is_account_member(account_id, 'agent'::account_role_enum))
  WITH CHECK (is_account_member(account_id, 'agent'::account_role_enum));
CREATE POLICY lead_form_bookings_delete ON public.lead_form_bookings FOR DELETE
  USING (is_account_member(account_id, 'agent'::account_role_enum));

-- message_reactions (agent, via messages -> conversations)
DROP POLICY IF EXISTS message_reactions_modify ON public.message_reactions;
CREATE POLICY message_reactions_insert ON public.message_reactions FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = message_reactions.message_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
CREATE POLICY message_reactions_update ON public.message_reactions FOR UPDATE
  USING (EXISTS (SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = message_reactions.message_id AND is_account_member(c.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = message_reactions.message_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
CREATE POLICY message_reactions_delete ON public.message_reactions FOR DELETE
  USING (EXISTS (SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = message_reactions.message_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));

-- messages (agent, via conversations)
DROP POLICY IF EXISTS messages_modify ON public.messages;
CREATE POLICY messages_insert ON public.messages FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
CREATE POLICY messages_update ON public.messages FOR UPDATE
  USING (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));
CREATE POLICY messages_delete ON public.messages FOR DELETE
  USING (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'::account_role_enum)));

-- pipeline_stages (admin, via pipelines)
DROP POLICY IF EXISTS pipeline_stages_modify ON public.pipeline_stages;
CREATE POLICY pipeline_stages_insert ON public.pipeline_stages FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'::account_role_enum)));
CREATE POLICY pipeline_stages_update ON public.pipeline_stages FOR UPDATE
  USING (EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'::account_role_enum)));
CREATE POLICY pipeline_stages_delete ON public.pipeline_stages FOR DELETE
  USING (EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'::account_role_enum)));

-- uazapi_sync_jobs (admin)
DROP POLICY IF EXISTS uazapi_sync_jobs_modify ON public.uazapi_sync_jobs;
CREATE POLICY uazapi_sync_jobs_insert ON public.uazapi_sync_jobs FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'::account_role_enum));
CREATE POLICY uazapi_sync_jobs_update ON public.uazapi_sync_jobs FOR UPDATE
  USING (is_account_member(account_id, 'admin'::account_role_enum))
  WITH CHECK (is_account_member(account_id, 'admin'::account_role_enum));
CREATE POLICY uazapi_sync_jobs_delete ON public.uazapi_sync_jobs FOR DELETE
  USING (is_account_member(account_id, 'admin'::account_role_enum));
