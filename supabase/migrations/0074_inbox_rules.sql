-- Reglas del Buzón (ideas 2026-12-14, idea 3; Root: "Hazlas todas").
--
-- "Si el comercio dice RAPPI: Domicilios, con la Visa". Una regla llena la
-- categoría y el método de lo que llega de ese comercio; con `auto` (Anotar
-- sin preguntar) la app lo anota sola al abrir, por el mismo camino que
-- "Anotar", con Deshacer. Spec y revisión del consejo:
-- /mnt/project-files/reglas-buzon/ (spec.md, mesa.md).
--
-- Aditiva: una tabla nueva, una columna nueva en inbox y el resumen de las
-- 10 a. m. que deja de contar lo que se anota solo. Deshacer: drop table
-- inbox_rules cascade; alter table inbox drop column rule_id; y volver a
-- crear inbox_digest_targets como en 0063.

create table if not exists public.inbox_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- El comercio normalizado (merchantKey: minúsculas, sin tildes ni signos).
  merchant text not null check (char_length(merchant) between 3 and 60),
  category_id text check (category_id is null or char_length(category_id) <= 100),
  payment_method_id text check (payment_method_id is null or char_length(payment_method_id) <= 100),
  auto boolean not null default false,
  -- Cuántas veces se usó ("14 veces"): lo sube inbox_rule_hit.
  hits int not null default 0 check (hits between 0 and 1000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, merchant)
);

alter table public.inbox_rules enable row level security;
drop policy if exists "select_own" on public.inbox_rules;
drop policy if exists "insert_own" on public.inbox_rules;
drop policy if exists "update_own" on public.inbox_rules;
drop policy if exists "delete_own" on public.inbox_rules;
create policy "select_own" on public.inbox_rules for select using (auth.uid() = user_id);
create policy "insert_own" on public.inbox_rules for insert with check (auth.uid() = user_id);
create policy "update_own" on public.inbox_rules for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete_own" on public.inbox_rules for delete using (auth.uid() = user_id);
revoke all on public.inbox_rules from anon;
grant select, insert, update, delete on public.inbox_rules to authenticated;

-- Máximo 100 reglas por persona (mesa C): con un candado por usuario, dos
-- inserciones a la vez no pasan el tope.
create or replace function public.inbox_rules_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('inbox_rules:' || new.user_id::text));
  if (select count(*) from public.inbox_rules where user_id = new.user_id) >= 100 then
    raise exception 'inbox_rules: maximo 100 reglas' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists inbox_rules_cap on public.inbox_rules;
create trigger inbox_rules_cap before insert on public.inbox_rules
  for each row execute function public.inbox_rules_cap();

-- "N veces", sin leer y escribir desde dos teléfonos a la vez.
create or replace function public.inbox_rule_hit(p_id uuid, p_n int default 1) returns void
language sql security invoker set search_path = '' as $$
  update public.inbox_rules
  set hits = least(hits + greatest(least(p_n, 100), 0), 1000000)
  where id = p_id and user_id = auth.uid();
$$;
revoke all on function public.inbox_rule_hit(uuid, int) from public, anon;
grant execute on function public.inbox_rule_hit(uuid, int) to authenticated;

-- ingest la pone cuando una regla con Anotar sin preguntar coincide. Queda
-- puesta solo en lo que se anotó solo: Deshacer y anotar a mano la borran.
alter table public.inbox add column if not exists rule_id uuid references public.inbox_rules(id) on delete set null;

-- El resumen de las 10 a. m. no cuenta lo que se anota solo al abrir la app.
create or replace function public.inbox_digest_targets(p_fresh_days int default 3, p_limit int default 2000)
returns table (user_id uuid, pending int)
language sql stable security definer set search_path = public as $$
  select i.user_id, count(*)::int
  from public.inbox i
  left join public.settings s on s.user_id = i.user_id
  where i.status = 'pending'
    and i.rule_id is null
    and coalesce(s.inbox_digest, true)
    and exists (select 1 from public.push_subscriptions p where p.user_id = i.user_id)
  group by i.user_id
  having max(i.created_at) > now() - make_interval(days => greatest(p_fresh_days, 1))
  limit least(greatest(p_limit, 1), 5000);
$$;
revoke all on function public.inbox_digest_targets(int, int) from public, anon, authenticated;
grant execute on function public.inbox_digest_targets(int, int) to service_role;
