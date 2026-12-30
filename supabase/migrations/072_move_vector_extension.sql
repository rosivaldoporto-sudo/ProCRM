-- 072: move a extensão pgvector do schema public para extensions.
--
-- O único código que usa operadores do vector é match_ai_knowledge_semantic
-- (migration 030). Ela tem search_path fixo em `public`, então passa a
-- incluir `extensions` para resolver <=> e o tipo vector.
-- O tipo da coluna ai_knowledge_chunks.embedding é guardado por OID e não é
-- afetado pela mudança de schema.

CREATE SCHEMA IF NOT EXISTS extensions;
ALTER EXTENSION vector SET SCHEMA extensions;
ALTER FUNCTION public.match_ai_knowledge_semantic(uuid, text, integer)
  SET search_path = public, extensions;
