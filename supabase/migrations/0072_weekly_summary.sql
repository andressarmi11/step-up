-- Resumen del lunes (idea 8, Root 2026-12-14). Re-ejecutable y solo aditiva.
--
-- 1. settings.weekly_summary: el interruptor de Ajustes › Notificaciones.
--    null = encendido, como los avisos diarios (0063).
-- 2. weekly_summary_targets(p_since): quién puede recibirlo el lunes a las
--    8 a. m. (Colombia): lo tiene encendido, terminó la bienvenida, tiene un
--    dispositivo con notificaciones y anotó algo (o le llegó algo al Buzón)
--    en los 14 días antes de p_since, o terminó la bienvenida en ese tiempo:
--    a quien dejó la app no le sigue sonando (la misma regla que 0065).
--    Si de verdad hay algo que contar lo decide send-reminders con las
--    reglas de la app (weekTotals en pushText.ts): sin gastos la semana
--    pasada ni pagos esta semana, no se manda nada.
--    Solo para service_role (la Edge Function send-reminders).
-- 3. Un cron semanal que llama a send-reminders con {"digest":"weekly"},
--    copiando el comando del job de cada 10 minutos (URL y secreto de
--    Vault), como 0063: esta migración no lleva ni la URL ni ningún secreto.

alter table public.settings add column if not exists weekly_summary boolean;

create or replace function public.weekly_summary_targets(p_since timestamptz, p_limit int default 2000)
returns table (user_id uuid, currency text)
language sql stable security definer set search_path = public as $$
  select s.user_id, s.currency
  from public.settings s
  where coalesce(s.weekly_summary, true)
    and s.onboarded_at is not null
    and exists (select 1 from public.push_subscriptions p where p.user_id = s.user_id)
    and (
      s.onboarded_at >= p_since - interval '14 days'
      or exists (select 1 from public.transactions t where t.user_id = s.user_id and t.created_at >= p_since - interval '14 days')
      or exists (select 1 from public.inbox i where i.user_id = s.user_id and i.created_at >= p_since - interval '14 days')
    )
  limit least(greatest(p_limit, 1), 5000);
$$;

revoke all on function public.weekly_summary_targets(timestamptz, int) from public, anon, authenticated;
grant execute on function public.weekly_summary_targets(timestamptz, int) to service_role;

do $$
declare
  base text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return;
  end if;
  execute $q$ select command from cron.job where jobname = 'send-reminders-every-10-min' $q$ into base;
  if base is null or position($b$body := '{}'::jsonb$b$ in base) = 0 then
    return;
  end if;
  -- 13:00 UTC del lunes = 8 a. m. en Colombia (UTC-5, sin horario de verano).
  perform cron.schedule('weekly-summary-monday', '0 13 * * 1',
    replace(base, $b$body := '{}'::jsonb$b$, $b$body := '{"digest":"weekly"}'::jsonb$b$));
end
$$;
