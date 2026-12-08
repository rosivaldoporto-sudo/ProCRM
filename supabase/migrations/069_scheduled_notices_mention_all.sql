-- ============================================================
-- 069_scheduled_notices_mention_all.sql — opção "marcar todos" no aviso
--
-- mention_all: quando true, o envio ao grupo marca todos os participantes.
--
-- Idempotente — pode ser executada mais de uma vez.
-- ============================================================

ALTER TABLE public.scheduled_notices
  ADD COLUMN IF NOT EXISTS mention_all BOOLEAN NOT NULL DEFAULT FALSE;
