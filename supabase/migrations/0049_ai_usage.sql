-- Step up AI con Workers AI gratis (plan-asistente-y-glass, 1.3.0).
-- Cupos diarios (UTC, como el cupo gratis de Cloudflare): 10 respuestas
-- con IA por persona y 60 en total. Solo aditivo. Las tablas no tienen
-- políticas: nadie las lee ni escribe directo, solo ai_take_quota().

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;

create table if not exists public.ai_usage_global (
  day date primary key,
  count int not null default 0
);
alter table public.ai_usage_global enable row level security;

-- 'ok' (y cuenta una), 'user' (ya usó las suyas hoy), 'global' (se acabó el
-- cupo de todos) o 'auth' (sin sesión).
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
  if coalesce(mine, 0) >= 10 then return 'user'; end if;
  select count into everyone from public.ai_usage_global where day = today;
  if coalesce(everyone, 0) >= 60 then return 'global'; end if;
  insert into public.ai_usage as u (user_id, day, count) values (uid, today, 1)
    on conflict (user_id, day) do update set count = u.count + 1;
  insert into public.ai_usage_global as g (day, count) values (today, 1)
    on conflict (day) do update set count = g.count + 1;
  return 'ok';
end;
$$;

revoke all on function public.ai_take_quota() from public, anon;
grant execute on function public.ai_take_quota() to authenticated;
