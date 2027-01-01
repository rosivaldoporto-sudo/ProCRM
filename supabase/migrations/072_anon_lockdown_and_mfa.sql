-- ============================================================
-- 072_anon_lockdown_and_mfa
--
-- 1. VISITANTE SEM LOGIN NÃO TOCA NAS TABELAS
--    O papel `anon` (a chave pública que vai no JavaScript do site) tinha
--    SELECT, INSERT, UPDATE e DELETE em 43 tabelas, entre elas api_keys e
--    whatsapp_config. O RLS barrava tudo, mas era a única barreira: uma
--    policy errada exporia a tabela na hora. Nenhuma tela usa esse acesso;
--    os formulários públicos passam pelo servidor e o convite usa a função
--    peek_invitation(), que continua liberada.
--
-- 2. VERIFICAÇÃO EM DUAS ETAPAS VALE NO BANCO
--    Com a senha de alguém, dá para entrar direto na API do Supabase, sem
--    passar pelas telas do app. Se a exigência do código ficasse só no app,
--    não protegeria nada. Quem ativou a verificação passa a precisar de uma
--    sessão aal2 (código confirmado) para ler ou gravar qualquer linha.
--    Quem não ativou continua como antes.
--
-- TABELAS NOVAS: repita a policy `mfa_required` (seção 2) em toda tabela que
-- `authenticated` acessar, e dê os GRANTs na própria migration.
--
-- Idempotente.
-- ============================================================

-- Falha logo, em vez de travar o app, se uma tabela estiver ocupada.
SET lock_timeout = '5s';

-- ---------- 1. Acesso anônimo ----------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon;

-- TRUNCATE ignora o RLS. Ninguém logado precisa destes três.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public
  FROM authenticated;

-- Sem login devolvia sempre vazio; só as policies de `authenticated` usam.
REVOKE EXECUTE ON FUNCTION public.current_account_ids() FROM PUBLIC, anon;

-- ---------- 2. Verificação em duas etapas ----------
-- Schema fora da API: a função serve às policies, não a chamadas externas.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.mfa_satisfied()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    OR NOT EXISTS (
      SELECT 1
      FROM auth.mfa_factors f
      WHERE f.user_id = auth.uid()
        AND f.status = 'verified'
    );
$$;

REVOKE ALL ON FUNCTION private.mfa_satisfied() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.mfa_satisfied() TO authenticated, service_role;

-- RESTRICTIVE: soma-se (AND) às policies de cada tabela, sem alterá-las. O
-- (SELECT ...) faz a função rodar uma vez por consulta, não uma por linha.
DO $$
DECLARE
  tbl RECORD;
BEGIN
  FOR tbl IN
    SELECT n.nspname, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p')
      AND c.relrowsecurity
      AND (n.nspname = 'public'
        OR (n.nspname = 'storage' AND c.relname = 'objects'))
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS mfa_required ON %I.%I', tbl.nspname, tbl.relname
    );
    EXECUTE format(
      'CREATE POLICY mfa_required ON %I.%I AS RESTRICTIVE FOR ALL '
      'TO authenticated USING ((SELECT private.mfa_satisfied())) '
      'WITH CHECK ((SELECT private.mfa_satisfied()))',
      tbl.nspname, tbl.relname
    );
  END LOOP;
END
$$;

-- As funções de equipe (aceitar convite, mudar papel, remover membro,
-- transferir a conta) são SECURITY DEFINER e não passam pelo RLS. Todas
-- alteram account_id ou account_role em profiles, então a regra entra no
-- trigger que já protege essas colunas.
CREATE OR REPLACE FUNCTION public.enforce_profile_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.account_role IS DISTINCT FROM OLD.account_role
     OR NEW.account_id IS DISTINCT FROM OLD.account_id
  THEN
    IF current_user = 'authenticated' THEN
      RAISE EXCEPTION
        'account_role and account_id cannot be changed directly; use the account member/invitation RPCs'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT private.mfa_satisfied() THEN
      RAISE EXCEPTION 'Two-factor verification required'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

RESET lock_timeout;
