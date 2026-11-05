-- Claude Haiku vuelve a Step up AI con su propio tope (1.5.0, Root
-- 2026-11-04: "Sí, con tope"; tiene US$5 prepagados sin recarga). Solo
-- para preguntas complejas (needsClaude); si se acaba, responde Workers AI
-- gratis. Topes configurables sin código, en el SQL Editor:
--   update public.claude_limits set per_user_day = 3, per_day = 10, per_month = 150;
-- Una respuesta cuesta cerca de US$0,01, así que 150 al mes son ~US$1,5.
-- Solo aditivo, sin delete, re-ejecutable. Nadie toca las tablas directo.

create table if not exists public.claude_limits (
  id boolean primary key default true check (id),
  per_user_day int not null default 3,
  per_day int not null default 10,
  per_month int not null default 150
);
insert into public.claude_limits (id) values (true) on conflict (id) do nothing;
alter table public.claude_limits enable row level security;

create table if not exists public.claude_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (user_id, day)
);
alter table public.claude_usage enable row level security;

create table if not exists public.claude_usage_global (
  day date primary key,
  count int not null default 0
);
alter table public.claude_usage_global enable row level security;

revoke all on public.claude_limits, public.claude_usage, public.claude_usage_global
  from anon, authenticated;

-- 'ok' (y cuenta una), 'user', 'global' (del día o del mes) o 'auth'.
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
