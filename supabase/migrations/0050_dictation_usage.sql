-- Dictado v2 (/mnt/project-files/dictado-v2/plan.md): el iPhone graba y el
-- Worker transcribe con Whisper de Workers AI gratis. Cupo diario propio
-- (UTC), aparte del de Step up AI: 30 dictados por persona y 300 en total.
-- Solo aditivo. Sin políticas: solo dictation_take_quota() las toca.

create table if not exists public.dictation_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (user_id, day)
);
alter table public.dictation_usage enable row level security;

create table if not exists public.dictation_usage_global (
  day date primary key,
  count int not null default 0
);
alter table public.dictation_usage_global enable row level security;

-- 'ok' (y cuenta uno), 'user', 'global' o 'auth', como ai_take_quota().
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
  if coalesce(mine, 0) >= 30 then return 'user'; end if;
  select count into everyone from public.dictation_usage_global where day = today;
  if coalesce(everyone, 0) >= 300 then return 'global'; end if;
  insert into public.dictation_usage as u (user_id, day, count) values (uid, today, 1)
    on conflict (user_id, day) do update set count = u.count + 1;
  insert into public.dictation_usage_global as g (day, count) values (today, 1)
    on conflict (day) do update set count = g.count + 1;
  return 'ok';
end;
$$;

revoke all on function public.dictation_take_quota() from public, anon;
grant execute on function public.dictation_take_quota() to authenticated;
