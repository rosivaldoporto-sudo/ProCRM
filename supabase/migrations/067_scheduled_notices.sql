-- ============================================================
-- 067_scheduled_notices.sql — avisos/lembretes agendados no WhatsApp
--
-- Um aviso é uma mensagem de texto que o CRM envia, na hora marcada,
-- para um grupo da conexão Uazapi, para um contato no privado, ou para
-- os dois ao mesmo tempo. Pode mencionar participantes do grupo.
--
-- Recorrência (campo schedule_kind):
--   once           — uma única vez em start_at
--   interval_hours — a cada N horas a partir de start_at
--   daily          — todo dia no mesmo horário (N = 1 dia)
--   every_days     — a cada N dias (N = 2 são "dias alternados")
--
-- ends_at e max_runs encerram a série. O envio é feito pelo worker
-- GET /api/avisos/cron (mesmo segredo x-cron-secret dos outros crons).
--
-- Server-only: RLS ativado sem policies e privilégios revogados, igual
-- a push_subscriptions. Toda leitura/escrita passa pelas rotas /api/avisos
-- que checam conta e papel.
--
-- Idempotente — pode rodar mais de uma vez.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.scheduled_notices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Nome interno para o usuário achar o aviso na lista.
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  -- Texto enviado. Limite conservador para o WhatsApp.
  message_text TEXT NOT NULL CHECK (char_length(message_text) BETWEEN 1 AND 4000),

  -- Destinos (pelo menos um).
  send_to_group BOOLEAN NOT NULL DEFAULT FALSE,
  group_jid TEXT,
  group_name TEXT,
  send_to_private BOOLEAN NOT NULL DEFAULT FALSE,
  private_phone TEXT,
  private_name TEXT,

  -- Participantes marcados no grupo: [{ "phone": "5571...", "name": "..." }]
  mentions JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Recorrência.
  schedule_kind TEXT NOT NULL,
  interval_value INTEGER,
  start_at TIMESTAMPTZ NOT NULL,
  next_run_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  max_runs INTEGER,

  status TEXT NOT NULL DEFAULT 'active',
  run_count INTEGER NOT NULL DEFAULT 0,
  last_run_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT scheduled_notices_kind_check
    CHECK (schedule_kind IN ('once', 'interval_hours', 'daily', 'every_days')),
  CONSTRAINT scheduled_notices_status_check
    CHECK (status IN ('active', 'paused', 'completed', 'cancelled')),
  CONSTRAINT scheduled_notices_interval_check
    CHECK (
      (schedule_kind IN ('once', 'daily') AND interval_value IS NULL)
      OR (schedule_kind IN ('interval_hours', 'every_days')
          AND interval_value BETWEEN 1 AND 8760)
    ),
  CONSTRAINT scheduled_notices_max_runs_check
    CHECK (max_runs IS NULL OR max_runs BETWEEN 1 AND 100000),
  CONSTRAINT scheduled_notices_target_check
    CHECK (
      (send_to_group OR send_to_private)
      AND (NOT send_to_group OR group_jid IS NOT NULL)
      AND (NOT send_to_private OR private_phone IS NOT NULL)
    ),
  CONSTRAINT scheduled_notices_mentions_check
    CHECK (jsonb_typeof(mentions) = 'array' AND jsonb_array_length(mentions) <= 50)
);

CREATE INDEX IF NOT EXISTS scheduled_notices_due_idx
  ON public.scheduled_notices (next_run_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS scheduled_notices_account_idx
  ON public.scheduled_notices (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.scheduled_notice_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  notice_id UUID NOT NULL REFERENCES public.scheduled_notices(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  target TEXT NOT NULL CHECK (target IN ('group', 'private')),
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  error TEXT,
  uazapi_message_id TEXT,
  scheduled_for TIMESTAMPTZ NOT NULL,
  ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS scheduled_notice_runs_notice_idx
  ON public.scheduled_notice_runs (notice_id, ran_at DESC);

ALTER TABLE public.scheduled_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_notice_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.scheduled_notices FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.scheduled_notice_runs FROM PUBLIC, anon, authenticated;
