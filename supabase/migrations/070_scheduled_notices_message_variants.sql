-- ============================================================
-- 070_scheduled_notices_message_variants.sql — várias mensagens por aviso
--
-- message_texts: lista de mensagens do aviso. A cada envio, uma é sorteada.
-- message_text continua existindo e guarda a primeira mensagem.
--
-- Idempotente — pode ser executada mais de uma vez.
-- ============================================================

ALTER TABLE public.scheduled_notices
  ADD COLUMN IF NOT EXISTS message_texts TEXT[] NOT NULL DEFAULT '{}';

UPDATE public.scheduled_notices
   SET message_texts = ARRAY[message_text]
 WHERE message_texts = '{}' AND message_text IS NOT NULL;
