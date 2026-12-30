-- 069: fixa search_path em funções do schema public que estavam mutáveis.
--
-- Evita que um objeto criado em outro schema sobrescreva a resolução de
-- nomes dentro da função. Usa um bloco DO para não depender da assinatura
-- exata de cada função (o advisor informa só o nome).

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
