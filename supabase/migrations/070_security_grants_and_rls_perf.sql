-- 070: fecha EXECUTE desnecessário e corrige policies de RLS.
--
-- 1. Triggers e rotinas de manutenção não são chamadas pelo app (grep em
--    src/ não encontra .rpc() para elas). Trigger não precisa de EXECUTE
--    para quem dispara o evento, então revogar de authenticated não quebra.
-- 2. touch_presence é chamada só pelo heartbeat, dentro do dashboard logado.
--    Tira anon/PUBLIC e reconcede explicitamente a authenticated/service_role.
-- 3. RLS: (select auth.uid()) evita reavaliar a função por linha.
-- 4. Policies ALL sobrepostas a SELECT viram uma policy por comando de
--    escrita (INSERT/UPDATE/DELETE), mantendo a policy de SELECT existente.
--    O acesso efetivo não muda: o SELECT já era dado pela policy *_select.

-- 1
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_conversation_assigned() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.merge_duplicate_contacts() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.merge_duplicate_conversations() FROM authenticated;

-- 2
REVOKE EXECUTE ON FUNCTION public.touch_presence(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_presence(TEXT) TO authenticated, service_role;

-- 3: notifications
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications FOR SELECT
  USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications FOR UPDATE
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- 3: profiles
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

-- 4: account_invitations (admin)
DROP POLICY IF EXISTS account_invitations_modify ON public.account_invitations;
CREATE POLICY account_invitations_insert ON public.account_invitations FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'::account_role_enum));
CREATE POLICY account_invitations_update ON public.account_invitations FOR UPDATE
  USING (is_account_member(account_id, 'admin'::account_role_enum))
  WITH CHECK (is_account_member(account_id, 'admin'::account_role_enum));
CREATE POLICY account_invitations_delete ON public.account_invitations FOR DELETE
  USING (is_account_member(account_id, 'admin'::account_role_enum));

-- 4: automation_steps (agent)
DROP POLICY IF EXISTS automation_steps_modify ON public.automation_steps;
CREATE POLICY automation_steps_insert ON public.automation_steps FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM automations a
    WHERE a.id = automation_steps.automation_id
      AND is_account_member(a.account_id, 'agent'::account_role_enum)));
CREATE POLICY automation_steps_update ON public.automation_steps FOR UPDATE
  USING (EXISTS (SELECT 1 FROM automations a
    WHERE a.id = automation_steps.automation_id
      AND is_account_member(a.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM automations a
    WHERE a.id = automation_steps.automation_id
      AND is_account_member(a.account_id, 'agent'::account_role_enum)));
CREATE POLICY automation_steps_delete ON public.automation_steps FOR DELETE
  USING (EXISTS (SELECT 1 FROM automations a
    WHERE a.id = automation_steps.automation_id
      AND is_account_member(a.account_id, 'agent'::account_role_enum)));

-- 4: broadcast_recipients (agent)
DROP POLICY IF EXISTS broadcast_recipients_modify ON public.broadcast_recipients;
CREATE POLICY broadcast_recipients_insert ON public.broadcast_recipients FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM broadcasts b
    WHERE b.id = broadcast_recipients.broadcast_id
      AND is_account_member(b.account_id, 'agent'::account_role_enum)));
CREATE POLICY broadcast_recipients_update ON public.broadcast_recipients FOR UPDATE
  USING (EXISTS (SELECT 1 FROM broadcasts b
    WHERE b.id = broadcast_recipients.broadcast_id
      AND is_account_member(b.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM broadcasts b
    WHERE b.id = broadcast_recipients.broadcast_id
      AND is_account_member(b.account_id, 'agent'::account_role_enum)));
CREATE POLICY broadcast_recipients_delete ON public.broadcast_recipients FOR DELETE
  USING (EXISTS (SELECT 1 FROM broadcasts b
    WHERE b.id = broadcast_recipients.broadcast_id
      AND is_account_member(b.account_id, 'agent'::account_role_enum)));

-- 4: contact_custom_values (agent)
DROP POLICY IF EXISTS contact_custom_values_modify ON public.contact_custom_values;
CREATE POLICY contact_custom_values_insert ON public.contact_custom_values FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM contacts c
    WHERE c.id = contact_custom_values.contact_id
      AND is_account_member(c.account_id, 'agent'::account_role_enum)));
CREATE POLICY contact_custom_values_update ON public.contact_custom_values FOR UPDATE
  USING (EXISTS (SELECT 1 FROM contacts c
    WHERE c.id = contact_custom_values.contact_id
      AND is_account_member(c.account_id, 'agent'::account_role_enum)))
  WITH CHECK (EXISTS (SELECT 1 FROM contacts c
    WHERE c.id = contact_custom_values.contact_id
      AND is_account_member(c.account_id, 'agent'::account_role_enum)));
CREATE POLICY contact_custom_values_delete ON public.contact_custom_values FOR DELETE
  USING (EXISTS (SELECT 1 FROM contacts c
    WHERE c.id = contact_custom_values.contact_id
      AND is_account_member(c.account_id, 'agent'::account_role_enum)));
