-- Auditoría 1.3.0 (D-1, D-6), 1.4.0. Solo aditivo, sin delete, re-ejecutable.
-- Los cupos de IA caben en las 10.000 neuronas gratis del día de Workers AI:
-- Step up AI 8 respuestas por persona y 30 en total (~210 neuronas cada una
-- con contexto lleno, hasta ~6.300), dictado 20 por persona y 100 en total
-- (el Worker ya no acepta más de ~37 s: hasta ~2.900). Total < 9.300.
-- Además, nadie toca las tablas de cupo directo: solo las funciones
-- security definer (D-6).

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

revoke all on public.ai_usage, public.ai_usage_global,
  public.dictation_usage, public.dictation_usage_global from anon, authenticated;
