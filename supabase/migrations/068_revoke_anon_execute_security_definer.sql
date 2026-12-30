-- 068: remove EXECUTE de `anon` em funções SECURITY DEFINER que não devem
-- ser chamadas sem login.
--
-- Motivo: o Supabase concede EXECUTE ao papel `anon` por padrão em funções
-- do schema public. Migrations anteriores faziam REVOKE ... FROM PUBLIC, o
-- que não remove o acesso direto do `anon`. O Security Advisor apontou isso.
--
-- Mantidos de propósito (não alterados aqui):
--   - peek_invitation(TEXT): anon precisa ver o convite antes do login (019).
--   - current_account_ids(): anon concedido na 062.
--   - touch_presence(TEXT): chamado com sessão autenticada; ver nota abaixo.

-- Funções de conta/convite usadas só por usuários logados.
REVOKE EXECUTE ON FUNCTION public.redeem_invitation(TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.set_member_role(UUID, account_role_enum) FROM anon;
REVOKE EXECUTE ON FUNCTION public.remove_account_member(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION public.transfer_account_ownership(UUID) FROM anon;

-- Usada pelas policies de RLS (que rodam como authenticated): manter
-- authenticated, só tirar anon.
REVOKE EXECUTE ON FUNCTION public.is_account_member(UUID, account_role_enum) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_account_member(UUID, account_role_enum) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_account_member(UUID, account_role_enum) TO authenticated, service_role;

-- Só service_role (resposta automática com IA).
REVOKE EXECUTE ON FUNCTION public.claim_ai_reply_slot(UUID, INTEGER) FROM anon;
REVOKE EXECUTE ON FUNCTION public.claim_ai_reply_slot(UUID, INTEGER) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_ai_reply_slot(UUID, INTEGER) FROM PUBLIC;

-- Triggers e rotinas de manutenção: não devem ser chamadas via API.
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_conversation_assigned() FROM anon;
REVOKE EXECUTE ON FUNCTION public.notify_conversation_assigned() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.merge_duplicate_contacts() FROM anon;
REVOKE EXECUTE ON FUNCTION public.merge_duplicate_contacts() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.merge_duplicate_conversations() FROM anon;
REVOKE EXECUTE ON FUNCTION public.merge_duplicate_conversations() FROM PUBLIC;

-- Nota: touch_presence(TEXT) aparece como acessível a anon e authenticated.
-- Ela grava presença do usuário logado; antes de revogar anon, confirmar que
-- o heartbeat só roda com sessão. Não alterado nesta migration.
