-- ============================================================
-- 068_scheduled_notices_weekly_monthly.sql — avisos semanais e mensais
--
-- Novos tipos de repetição:
--   weekly   — nos dias da semana em weekdays, a cada interval_value
--              semanas (1 = semanal, 2 = quinzenal)
--   monthly  — todo mês, no mesmo dia de start_at (sem intervalo)
--
-- weekdays: 0 = domingo … 6 = sábado. Obrigatório só para weekly.
--
-- Idempotente — pode ser executada mais de uma vez.
-- ============================================================

ALTER TABLE public.scheduled_notices
  ADD COLUMN IF NOT EXISTS weekdays SMALLINT[];

ALTER TABLE public.scheduled_notices
  DROP CONSTRAINT IF EXISTS scheduled_notices_kind_check;
ALTER TABLE public.scheduled_notices
  ADD CONSTRAINT scheduled_notices_kind_check
    CHECK (schedule_kind IN ('once', 'interval_hours', 'daily', 'every_days', 'weekly', 'monthly'));

ALTER TABLE public.scheduled_notices
  DROP CONSTRAINT IF EXISTS scheduled_notices_interval_check;
ALTER TABLE public.scheduled_notices
  ADD CONSTRAINT scheduled_notices_interval_check
    CHECK (
      (schedule_kind IN ('once', 'daily', 'monthly') AND interval_value IS NULL)
      OR (schedule_kind IN ('interval_hours', 'every_days')
          AND interval_value BETWEEN 1 AND 8760)
      OR (schedule_kind = 'weekly' AND interval_value BETWEEN 1 AND 52)
    );

ALTER TABLE public.scheduled_notices
  DROP CONSTRAINT IF EXISTS scheduled_notices_weekdays_check;
ALTER TABLE public.scheduled_notices
  ADD CONSTRAINT scheduled_notices_weekdays_check
    CHECK (
      schedule_kind <> 'weekly'
      OR (weekdays IS NOT NULL AND cardinality(weekdays) BETWEEN 1 AND 7)
    );
