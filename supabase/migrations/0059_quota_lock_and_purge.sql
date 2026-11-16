-- 0059 · Cupos atómicos y purga de contadores (auditoría 2026-11-15, SEC-2, LEG-3/BE-8, LEG-4).
--
-- Parte A (SEC-2, aditiva, va por el conector): los *_take_quota leían el
-- conteo, comparaban y sumaban sin bloqueo; N peticiones en paralelo pasaban
-- todas. Ahora cada una toma un candado de transacción antes de leer, así
-- que la comparación y la suma son una sola operación.
--
-- Parte B (LEG-3/BE-8/LEG-4, lleva delete: Root la pega en el SQL Editor
-- tras un dump): cleanup_expired borra los contadores de uso de más de 40
-- días (cubre el tope mensual de Claude y los 7 días de owner_stats), el
-- historial de pg_cron de más de 7 días y el archivo de consentimientos de
-- más de 2 años.

-- ── Parte A ────────────────────────────────────────────────────────────
create or replace function public.ai_take_quota()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  mine int;
  everyone int;
begin
  if uid is null then return 'auth'; end if;
  perform pg_advisory_xact_lock(hashtext('stepup.ai_quota'));
  select count into mine from public.ai_usage where user_id = uid and day = today;
  if coalesce(mine, 0) >= 8 then return 'user'; end if;
  select count into everyone from public.ai_usage_global where day = today;
  if coalesce(everyone, 0) >= 30 then return 'global'; end if;
  insert into public.ai_usage as u (user_id, day, count) values (uid, today, 1)
    on conflict (user_id, day) do update set count = u.count + 1;
  insert into public.ai_usage_global as g (day, count) values (today, 1)
    on conflict (day) do update set count = g.count + 1;
  return 'ok';
end;
$$;
revoke all on function public.ai_take_quota() from public, anon;
grant execute on function public.ai_take_quota() to authenticated;

create or replace function public.dictation_take_quota()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  mine int;
  everyone int;
begin
  if uid is null then return 'auth'; end if;
  perform pg_advisory_xact_lock(hashtext('stepup.dictation_quota'));
  select count into mine from public.dictation_usage where user_id = uid and day = today;
  if coalesce(mine, 0) >= 20 then return 'user'; end if;
  select count into everyone from public.dictation_usage_global where day = today;
  if coalesce(everyone, 0) >= 100 then return 'global'; end if;
  insert into public.dictation_usage as u (user_id, day, count) values (uid, today, 1)
    on conflict (user_id, day) do update set count = u.count + 1;
  insert into public.dictation_usage_global as g (day, count) values (today, 1)
    on conflict (day) do update set count = g.count + 1;
  return 'ok';
end;
$$;
revoke all on function public.dictation_take_quota() from public, anon;
grant execute on function public.dictation_take_quota() to authenticated;

create or replace function public.claude_take_quota()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  lim public.claude_limits;
  mine int;
  everyone int;
  month int;
begin
  if uid is null then return 'auth'; end if;
  perform pg_advisory_xact_lock(hashtext('stepup.claude_quota'));
  select * into lim from public.claude_limits where id;
  if lim is null then return 'global'; end if;
  select count into mine from public.claude_usage where user_id = uid and day = today;
  if coalesce(mine, 0) >= lim.per_user_day then return 'user'; end if;
  select count into everyone from public.claude_usage_global where day = today;
  if coalesce(everyone, 0) >= lim.per_day then return 'global'; end if;
  select coalesce(sum(count), 0) into month from public.claude_usage_global
    where day >= date_trunc('month', today)::date;
  if month >= lim.per_month then return 'global'; end if;
  insert into public.claude_usage as u (user_id, day, count) values (uid, today, 1)
    on conflict (user_id, day) do update set count = u.count + 1;
  insert into public.claude_usage_global as g (day, count) values (today, 1)
    on conflict (day) do update set count = g.count + 1;
  return 'ok';
end;
$$;
revoke all on function public.claude_take_quota() from public, anon;
grant execute on function public.claude_take_quota() to authenticated;

-- ── Parte B (reemplaza la de 0048) ─────────────────────────────────────
create or replace function public.cleanup_expired() returns void
language sql security definer set search_path = public as $$
  delete from public.inbox     where created_at < now() - interval '15 days';
  delete from public.reminders where remind_at  < now() - interval '15 days';
  delete from public.deletions where deleted_at < now() - interval '180 days';
  delete from public.savings_moves   where deleted_at < now() - interval '180 days';
  delete from public.trips           where deleted_at < now() - interval '180 days';
  delete from public.savings_pockets where deleted_at < now() - interval '180 days';
  delete from public.savings_plans   where deleted_at < now() - interval '180 days';
  delete from public.ai_usage               where day < current_date - 40;
  delete from public.ai_usage_global        where day < current_date - 40;
  delete from public.dictation_usage        where day < current_date - 40;
  delete from public.dictation_usage_global where day < current_date - 40;
  delete from public.claude_usage           where day < current_date - 40;
  delete from public.claude_usage_global    where day < current_date - 40;
  delete from public.consents_archive where archived_at < now() - interval '2 years';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
$$;
revoke all on function public.cleanup_expired() from public, anon, authenticated;
