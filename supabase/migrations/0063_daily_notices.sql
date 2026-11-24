-- Avisos diarios (1.35.0, Root 2026-11-24). Re-ejecutable y solo aditiva.
--
-- 1. settings.inbox_digest / settings.daily_nudge: los interruptores de
--    Ajustes › Notificaciones. null = encendido (nadie tiene que tocar nada).
-- 2. inbox_digest_targets(): quién recibe "Tienes N movimientos por
--    confirmar" (10 a. m. Colombia): tiene pendientes en el Buzón, al menos
--    uno llegó en los últimos p_fresh_days días (si las ignora, deja de
--    sonar hasta que llegue algo nuevo) y un dispositivo con notificaciones.
-- 3. daily_nudge_targets(p_since): quién recibe "¿Anotaste lo de hoy?"
--    (8 p. m. Colombia): terminó la bienvenida, tiene un dispositivo con
--    notificaciones y desde p_since (medianoche en Colombia) no entró nada,
--    ni anotado ni por el Buzón.
--    Las dos solo para service_role (la Edge Function send-reminders).
-- 4. Dos cron diarios que llaman a send-reminders con {"digest": ...},
--    copiando el comando del job de cada 10 minutos (URL y secreto de
--    Vault): esta migración no lleva ni la URL ni ningún secreto.

alter table public.settings add column if not exists inbox_digest boolean;
alter table public.settings add column if not exists daily_nudge boolean;

create or replace function public.inbox_digest_targets(p_fresh_days int default 3, p_limit int default 2000)
returns table (user_id uuid, pending int)
language sql stable security definer set search_path = public as $$
  select i.user_id, count(*)::int
  from public.inbox i
  left join public.settings s on s.user_id = i.user_id
  where i.status = 'pending'
    and coalesce(s.inbox_digest, true)
    and exists (select 1 from public.push_subscriptions p where p.user_id = i.user_id)
  group by i.user_id
  having max(i.created_at) > now() - make_interval(days => greatest(p_fresh_days, 1))
  limit least(greatest(p_limit, 1), 5000);
$$;

create or replace function public.daily_nudge_targets(p_since timestamptz, p_limit int default 2000)
returns table (user_id uuid)
language sql stable security definer set search_path = public as $$
  select s.user_id
  from public.settings s
  where coalesce(s.daily_nudge, true)
    and s.onboarded_at is not null
    and exists (select 1 from public.push_subscriptions p where p.user_id = s.user_id)
    and not exists (select 1 from public.transactions t where t.user_id = s.user_id and t.created_at >= p_since)
    and not exists (select 1 from public.inbox i where i.user_id = s.user_id and i.created_at >= p_since)
  limit least(greatest(p_limit, 1), 5000);
$$;

revoke all on function public.inbox_digest_targets(int, int) from public, anon, authenticated;
revoke all on function public.daily_nudge_targets(timestamptz, int) from public, anon, authenticated;
grant execute on function public.inbox_digest_targets(int, int) to service_role;
grant execute on function public.daily_nudge_targets(timestamptz, int) to service_role;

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
  -- 15:00 UTC = 10 a. m. y 01:00 UTC = 8 p. m. en Colombia (UTC-5, sin horario de verano).
  perform cron.schedule('inbox-digest-daily', '0 15 * * *',
    replace(base, $b$body := '{}'::jsonb$b$, $b$body := '{"digest":"inbox"}'::jsonb$b$));
  perform cron.schedule('daily-nudge-daily', '0 1 * * *',
    replace(base, $b$body := '{}'::jsonb$b$, $b$body := '{"digest":"nudge"}'::jsonb$b$));
end
$$;
