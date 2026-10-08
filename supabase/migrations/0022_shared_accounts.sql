-- Cuentas compartidas (docs/COMPARTIDAS.md). Re-ejecutable.
--
-- Cinco tablas: el grupo, sus miembros (con usuario, o solo un correo
-- mientras la invitación está pendiente), los gastos, cómo se divide cada
-- uno y los pagos entre miembros ("saldar").
--
-- Seguridad:
--  * RLS: solo los miembros ACTIVOS de un grupo leen sus filas. Nadie escribe
--    directo en estas tablas (no hay políticas de insert/update/delete): todo
--    cambio pasa por las funciones de abajo, que validan en el servidor quién
--    llama, que el reparto sume el total, que un pago no supere lo que se
--    debe y que nadie salga con saldos pendientes. Un cliente modificado no
--    puede inventar deudas ni meterse en un grupo ajeno.
--  * Los movimientos personales siguen privados: cada dispositivo escribe
--    SUS movimientos a partir del grupo (src/domain/shared/effect.ts), con
--    la RLS de siempre en transactions. Por eso transactions solo gana cuatro
--    columnas para saber de dónde viene cada uno.
--  * Los correos de los invitados solo se guardan mientras la invitación
--    está pendiente; al aceptarla se borran.
--
-- Costo: la app lee todo lo suyo con UNA llamada (shared_snapshot) por
-- ciclo de sincronización. Sin Edge Functions ni servicios nuevos.

-- ── Tablas ─────────────────────────────────────────────────────────────
create table if not exists public.shared_groups (
  id text primary key default gen_random_uuid()::text,
  name text not null check (char_length(name) between 1 and 60),
  type text not null check (type in ('hogar', 'viaje', 'comida', 'salida', 'otro')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  invite_code text not null unique check (invite_code ~ '^[A-Z0-9]{6,16}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.shared_members (
  id text primary key default gen_random_uuid()::text,
  group_id text not null references public.shared_groups(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  email text check (email is null or char_length(email) <= 254),
  display_name text not null check (char_length(display_name) between 1 and 60),
  role text not null default 'member' check (role in ('admin', 'member')),
  status text not null default 'pending' check (status in ('pending', 'active', 'left')),
  invited_by text references public.shared_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create unique index if not exists shared_members_pending_email
  on public.shared_members (group_id, lower(email)) where email is not null;
create index if not exists shared_members_user_idx on public.shared_members (user_id) where user_id is not null;
create index if not exists shared_members_email_idx on public.shared_members (lower(email)) where email is not null;

create table if not exists public.shared_expenses (
  id text primary key default gen_random_uuid()::text,
  group_id text not null references public.shared_groups(id) on delete cascade,
  concept text not null check (char_length(concept) between 1 and 80),
  category_key text not null check (category_key ~ '^[a-z_]{1,30}$'),
  amount bigint not null check (amount > 0 and amount <= 1000000000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  paid_by text not null references public.shared_members(id),
  split_mode text not null check (split_mode in ('equal', 'pct', 'exact')),
  date date not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shared_expenses_group_idx on public.shared_expenses (group_id);

create table if not exists public.shared_splits (
  expense_id text not null references public.shared_expenses(id) on delete cascade,
  member_id text not null references public.shared_members(id),
  amount bigint not null check (amount > 0),
  pct numeric(5, 2) check (pct is null or (pct >= 0 and pct <= 100)),
  primary key (expense_id, member_id)
);

create table if not exists public.shared_settlements (
  id text primary key default gen_random_uuid()::text,
  group_id text not null references public.shared_groups(id) on delete cascade,
  from_member text not null references public.shared_members(id),
  to_member text not null references public.shared_members(id),
  amount bigint not null check (amount > 0 and amount <= 1000000000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  method text not null check (method in ('transfer', 'cash', 'nequi')),
  date date not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_member <> to_member)
);
create index if not exists shared_settlements_group_idx on public.shared_settlements (group_id);

-- Cada movimiento sabe si viene de una cuenta compartida (src/domain/types.ts).
alter table public.transactions add column if not exists shared_kind text;
alter table public.transactions add column if not exists shared_group_id text;
alter table public.transactions add column if not exists shared_expense_id text;
alter table public.transactions add column if not exists shared_settlement_id text;
alter table public.transactions drop constraint if exists transactions_shared_kind_check;
alter table public.transactions add constraint transactions_shared_kind_check
  check (shared_kind is null or shared_kind in ('share', 'lent', 'reimbursement'));

-- ── Ayudantes ──────────────────────────────────────────────────────────
-- Mi fila de miembro ACTIVO en el grupo, o null.
create or replace function public.shared_my_member(p_group text) returns text
language sql stable security definer set search_path = '' as $$
  select id from public.shared_members
  where group_id = p_group and user_id = auth.uid() and status = 'active'
$$;

create or replace function public.shared_is_member(p_group text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shared_members
    where group_id = p_group and user_id = auth.uid() and status = 'active'
  )
$$;

-- Saldo entre a y b, del lado de a (positivo: b le debe a a). La misma
-- fórmula que pairBalance() en src/domain/shared/balance.ts.
create or replace function public.shared_pair(p_group text, a text, b text) returns bigint
language sql stable security definer set search_path = '' as $$
  select
      coalesce((select sum(s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.paid_by = a and s.member_id = b), 0)
    - coalesce((select sum(s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.paid_by = b and s.member_id = a), 0)
    - coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and from_member = b and to_member = a), 0)
    + coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and from_member = a and to_member = b), 0)
$$;

-- 8 caracteres de un alfabeto sin 0/O/1/I (32 símbolos = 40 bits), de
-- gen_random_uuid(), que usa el generador seguro del servidor.
create or replace function public.shared_new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  code text;
  i int;
  idx int[] := array[0, 1, 2, 3, 4, 5, 10, 11];
begin
  loop
    bytes := uuid_send(gen_random_uuid());
    code := '';
    foreach i in array idx loop
      code := code || substr(alphabet, 1 + (get_byte(bytes, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.shared_groups where invite_code = code);
  end loop;
  return code;
end;
$$;

create or replace function public.shared_require_uid() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

create or replace function public.shared_clean_name(p text, fallback text) returns text
language sql immutable set search_path = '' as $$
  select left(coalesce(nullif(btrim(p), ''), fallback), 60)
$$;

-- ── RLS: solo leer, y solo los miembros activos ────────────────────────
alter table public.shared_groups enable row level security;
alter table public.shared_members enable row level security;
alter table public.shared_expenses enable row level security;
alter table public.shared_splits enable row level security;
alter table public.shared_settlements enable row level security;

drop policy if exists shared_groups_select on public.shared_groups;
create policy shared_groups_select on public.shared_groups
  for select using (public.shared_is_member(id));
drop policy if exists shared_members_select on public.shared_members;
create policy shared_members_select on public.shared_members
  for select using (public.shared_is_member(group_id));
drop policy if exists shared_expenses_select on public.shared_expenses;
create policy shared_expenses_select on public.shared_expenses
  for select using (public.shared_is_member(group_id));
drop policy if exists shared_splits_select on public.shared_splits;
create policy shared_splits_select on public.shared_splits
  for select using (exists (
    select 1 from public.shared_expenses e where e.id = expense_id and public.shared_is_member(e.group_id)
  ));
drop policy if exists shared_settlements_select on public.shared_settlements;
create policy shared_settlements_select on public.shared_settlements
  for select using (public.shared_is_member(group_id));

-- ── Leer todo lo mío en una sola llamada ───────────────────────────────
create or replace function public.shared_snapshot() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  return jsonb_build_object(
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'type', g.type, 'currency', g.currency,
        'invite_code', g.invite_code, 'created_at', g.created_at, 'me_id', m.id,
        'members', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', x.id, 'user_id', x.user_id, 'email', x.email, 'display_name', x.display_name,
            'role', x.role, 'status', x.status
          ) order by x.created_at, x.id), '[]'::jsonb)
          from public.shared_members x where x.group_id = g.id
        ),
        'expenses', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', e.id, 'concept', e.concept, 'category_key', e.category_key, 'amount', e.amount,
            'currency', e.currency, 'paid_by', e.paid_by, 'split_mode', e.split_mode, 'date', e.date,
            'created_at', e.created_at,
            'splits', (
              select coalesce(jsonb_agg(jsonb_build_object('member_id', s.member_id, 'amount', s.amount, 'pct', s.pct)), '[]'::jsonb)
              from public.shared_splits s where s.expense_id = e.id
            )
          ) order by e.date desc, e.created_at desc), '[]'::jsonb)
          from public.shared_expenses e where e.group_id = g.id
        ),
        'settlements', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', t.id, 'from', t.from_member, 'to', t.to_member, 'amount', t.amount, 'currency', t.currency,
            'method', t.method, 'date', t.date, 'created_at', t.created_at
          ) order by t.date desc, t.created_at desc), '[]'::jsonb)
          from public.shared_settlements t where t.group_id = g.id
        )
      ) order by g.created_at desc)
      from public.shared_members m join public.shared_groups g on g.id = m.group_id
      where m.user_id = uid and m.status = 'active'
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'member_id', m.id, 'group_id', g.id, 'group_name', g.name, 'group_type', g.type,
        'inviter_name', coalesce(inv.display_name, ''),
        'member_count', (select count(*) from public.shared_members c where c.group_id = g.id and c.status <> 'left')
      ) order by m.created_at desc)
      from public.shared_members m
      join public.shared_groups g on g.id = m.group_id
      left join public.shared_members inv on inv.id = m.invited_by
      where m.status = 'pending'
        and (m.user_id = uid or (m.user_id is null and mail <> '' and lower(m.email) = mail))
        and not exists (
          select 1 from public.shared_members a where a.group_id = m.group_id and a.user_id = uid and a.status = 'active'
        )
    ), '[]'::jsonb)
  );
end;
$$;

-- ── Crear una cuenta ───────────────────────────────────────────────────
create or replace function public.shared_create_group(
  p_name text, p_type text, p_currency text, p_display_name text,
  p_contacts uuid[] default '{}'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
  gid text;
  me text;
  c uuid;
  cname text;
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'shared:bad_name' using errcode = '22023';
  end if;
  if coalesce(array_length(p_contacts, 1), 0) > 30 then
    raise exception 'shared:too_many' using errcode = '22023';
  end if;
  if (select count(*) from public.shared_groups where created_by = uid) >= 100 then
    raise exception 'shared:too_many' using errcode = '22023';
  end if;

  insert into public.shared_groups (name, type, currency, invite_code, created_by)
  values (btrim(p_name), p_type, upper(p_currency), public.shared_new_code(), uid)
  returning id into gid;

  insert into public.shared_members (group_id, user_id, display_name, role, status)
  values (gid, uid, public.shared_clean_name(p_display_name, split_part(mail, '@', 1)), 'admin', 'active')
  returning id into me;

  foreach c in array coalesce(p_contacts, '{}') loop
    continue when c = uid;
    -- Only people you already share an account with: there's no directory.
    select b.display_name into cname
    from public.shared_members a join public.shared_members b on b.group_id = a.group_id
    where a.user_id = uid and a.status = 'active' and b.user_id = c and b.status = 'active'
    order by b.updated_at desc limit 1;
    continue when cname is null;
    insert into public.shared_members (group_id, user_id, display_name, invited_by)
    values (gid, c, cname, me)
    on conflict do nothing;
  end loop;

  return gid;
end;
$$;

-- ── Invitar a alguien con quien ya compartes otra cuenta ────────────────
-- (A todos los demás se les invita con el enlace /u/<código>.)
create or replace function public.shared_invite(p_group text, p_contact uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  me text := public.shared_my_member(p_group);
  existing text;
  cname text;
  mid text;
begin
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if (select count(*) from public.shared_members where group_id = p_group) >= 50 then
    raise exception 'shared:too_many' using errcode = '22023';
  end if;

  select b.display_name into cname
  from public.shared_members a join public.shared_members b on b.group_id = a.group_id
  where a.user_id = uid and a.status = 'active' and b.user_id = p_contact and b.status = 'active'
  order by b.updated_at desc limit 1;
  if cname is null then raise exception 'shared:not_contact' using errcode = '42501'; end if;
  select id into existing from public.shared_members where group_id = p_group and user_id = p_contact;
  if existing is not null then
    update public.shared_members set status = case when status = 'active' then status else 'pending' end,
      invited_by = me, updated_at = now()
    where id = existing;
    return existing;
  end if;
  insert into public.shared_members (group_id, user_id, display_name, invited_by)
  values (p_group, p_contact, cname, me) returning id into mid;
  return mid;
end;
$$;

-- ── Enlace /u/<código>: ver de qué cuenta es y unirse ──────────────────
create or replace function public.shared_preview(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  g public.shared_groups;
begin
  select * into g from public.shared_groups where invite_code = upper(btrim(coalesce(p_code, '')));
  if g.id is null then return null; end if;
  return jsonb_build_object(
    'id', g.id, 'name', g.name, 'type', g.type,
    'member_count', (select count(*) from public.shared_members where group_id = g.id and status = 'active'),
    'already_member', exists (select 1 from public.shared_members where group_id = g.id and user_id = uid and status = 'active')
  );
end;
$$;

create or replace function public.shared_join(p_code text, p_display_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
  gid text;
  mid text;
  dn text := public.shared_clean_name(p_display_name, split_part(mail, '@', 1));
begin
  select id into gid from public.shared_groups where invite_code = upper(btrim(coalesce(p_code, '')));
  if gid is null then raise exception 'shared:bad_code' using errcode = 'P0002'; end if;

  select id into mid from public.shared_members where group_id = gid and user_id = uid;
  if mid is not null then
    update public.shared_members set status = 'active', email = null, display_name = dn, updated_at = now() where id = mid;
    return gid;
  end if;
  -- An invitation to my e-mail (maybe already in some splits): claim it.
  update public.shared_members set user_id = uid, email = null, status = 'active', display_name = dn, updated_at = now()
  where id = (
    select id from public.shared_members
    where group_id = gid and user_id is null and mail <> '' and lower(email) = mail
    order by created_at limit 1
  );
  if found then return gid; end if;
  if (select count(*) from public.shared_members where group_id = gid) >= 50 then
    raise exception 'shared:too_many' using errcode = '22023';
  end if;
  insert into public.shared_members (group_id, user_id, display_name, status) values (gid, uid, dn, 'active');
  return gid;
end;
$$;

-- ── Invitaciones recibidas ─────────────────────────────────────────────
create or replace function public.shared_answer_invite(p_member text, p_accept boolean, p_display_name text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
  m public.shared_members;
begin
  select * into m from public.shared_members
  where id = p_member and status = 'pending'
    and (user_id = uid or (user_id is null and mail <> '' and lower(email) = mail));
  if m.id is null then raise exception 'shared:no_invite' using errcode = 'P0002'; end if;
  if exists (select 1 from public.shared_members where group_id = m.group_id and user_id = uid and id <> m.id) then
    -- Already in the group with another row (joined by link): drop this one if unused.
    update public.shared_members set status = 'left', email = null, updated_at = now() where id = m.id;
    return m.group_id;
  end if;
  update public.shared_members set
    user_id = uid, email = null,
    status = case when p_accept then 'active' else 'left' end,
    display_name = case when p_accept then public.shared_clean_name(p_display_name, m.display_name) else display_name end,
    updated_at = now()
  where id = m.id;
  return m.group_id;
end;
$$;

-- ── Gastos ─────────────────────────────────────────────────────────────
create or replace function public.shared_add_expense(
  p_group text, p_concept text, p_category_key text, p_amount bigint, p_paid_by text,
  p_split_mode text, p_date date, p_splits jsonb
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  me text := public.shared_my_member(p_group);
  cur text;
  eid text;
  n int;
  total bigint;
  pct_total numeric;
begin
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_concept, ''))) not between 1 and 80
     or coalesce(p_amount, 0) <= 0 or p_amount > 1000000000000
     or p_split_mode not in ('equal', 'pct', 'exact')
     or p_date is null or p_date < date '2000-01-01' or p_date > current_date + 366
     or jsonb_typeof(p_splits) <> 'array' then
    raise exception 'shared:bad_expense' using errcode = '22023';
  end if;
  if not exists (select 1 from public.shared_members where id = p_paid_by and group_id = p_group and status <> 'left') then
    raise exception 'shared:bad_payer' using errcode = '22023';
  end if;

  select count(*), coalesce(sum((s ->> 'amount')::bigint), 0), coalesce(sum((s ->> 'pct')::numeric), 0)
  into n, total, pct_total
  from jsonb_array_elements(p_splits) s;
  if n = 0 or n > 50 or total <> p_amount
     or (p_split_mode = 'pct' and pct_total <> 100)
     or exists (select 1 from jsonb_array_elements(p_splits) s where (s ->> 'amount')::bigint < 0)
     or (select count(distinct s ->> 'member_id') from jsonb_array_elements(p_splits) s) <> n
     or exists (
       select 1 from jsonb_array_elements(p_splits) s
       where not exists (
         select 1 from public.shared_members m
         where m.id = s ->> 'member_id' and m.group_id = p_group and m.status <> 'left'
       )
     ) then
    raise exception 'shared:bad_split' using errcode = '22023';
  end if;

  select currency into cur from public.shared_groups where id = p_group;
  insert into public.shared_expenses (group_id, concept, category_key, amount, currency, paid_by, split_mode, date, created_by)
  values (p_group, btrim(p_concept), p_category_key, p_amount, cur, p_paid_by, p_split_mode, p_date, uid)
  returning id into eid;
  insert into public.shared_splits (expense_id, member_id, amount, pct)
  select eid, s ->> 'member_id', (s ->> 'amount')::bigint,
         case when p_split_mode = 'pct' then (s ->> 'pct')::numeric else null end
  from jsonb_array_elements(p_splits) s
  where (s ->> 'amount')::bigint > 0;
  return eid;
end;
$$;

create or replace function public.shared_delete_expense(p_expense text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  gid text;
begin
  perform public.shared_require_uid();
  select group_id into gid from public.shared_expenses where id = p_expense;
  if gid is null then return; end if;
  if not public.shared_is_member(gid) then raise exception 'shared:not_member' using errcode = '42501'; end if;
  delete from public.shared_expenses where id = p_expense;
end;
$$;

-- ── Saldar ─────────────────────────────────────────────────────────────
create or replace function public.shared_settle(
  p_group text, p_from text, p_to text, p_amount bigint, p_method text, p_date date
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  me text := public.shared_my_member(p_group);
  owed bigint;
  sid text;
begin
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if p_from = p_to or me not in (p_from, p_to)
     or coalesce(p_amount, 0) <= 0 or p_method not in ('transfer', 'cash', 'nequi')
     or p_date is null or p_date < date '2000-01-01' or p_date > current_date + 366
     or (select count(*) from public.shared_members where group_id = p_group and id in (p_from, p_to)) <> 2 then
    raise exception 'shared:bad_settlement' using errcode = '22023';
  end if;
  -- What `from` owes `to`, seen from `to`'s side.
  owed := public.shared_pair(p_group, p_to, p_from);
  if p_amount > owed then raise exception 'shared:over_balance' using errcode = '22023'; end if;
  insert into public.shared_settlements (group_id, from_member, to_member, amount, currency, method, date, created_by)
  values (p_group, p_from, p_to, p_amount, (select currency from public.shared_groups where id = p_group), p_method, p_date, uid)
  returning id into sid;
  return sid;
end;
$$;

-- ── Salir (solo a paz y salvo) ─────────────────────────────────────────
create or replace function public.shared_leave(p_group text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text;
begin
  perform public.shared_require_uid();
  me := public.shared_my_member(p_group);
  if me is null then return; end if;
  if exists (
    select 1 from public.shared_members x
    where x.group_id = p_group and x.id <> me and public.shared_pair(p_group, me, x.id) <> 0
  ) then
    raise exception 'shared:unsettled' using errcode = '22023';
  end if;
  update public.shared_members set status = 'left', updated_at = now() where id = me;
end;
$$;

-- ── Permisos: solo usuarios con sesión, y solo por estas funciones ─────
revoke all on function public.shared_my_member(text) from public, anon;
revoke all on function public.shared_is_member(text) from public, anon;
revoke all on function public.shared_pair(text, text, text) from public, anon, authenticated;
revoke all on function public.shared_new_code() from public, anon, authenticated;
revoke all on function public.shared_require_uid() from public, anon;
revoke all on function public.shared_clean_name(text, text) from public, anon;
revoke all on function public.shared_snapshot() from public, anon;
revoke all on function public.shared_create_group(text, text, text, text, uuid[]) from public, anon;
revoke all on function public.shared_invite(text, uuid) from public, anon;
revoke all on function public.shared_preview(text) from public, anon;
revoke all on function public.shared_join(text, text) from public, anon;
revoke all on function public.shared_answer_invite(text, boolean, text) from public, anon;
revoke all on function public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb) from public, anon;
revoke all on function public.shared_delete_expense(text) from public, anon;
revoke all on function public.shared_settle(text, text, text, bigint, text, date) from public, anon;
revoke all on function public.shared_leave(text) from public, anon;

grant execute on function public.shared_my_member(text) to authenticated;
grant execute on function public.shared_is_member(text) to authenticated;
grant execute on function public.shared_require_uid() to authenticated;
grant execute on function public.shared_clean_name(text, text) to authenticated;
grant execute on function public.shared_snapshot() to authenticated;
grant execute on function public.shared_create_group(text, text, text, text, uuid[]) to authenticated;
grant execute on function public.shared_invite(text, uuid) to authenticated;
grant execute on function public.shared_preview(text) to authenticated;
grant execute on function public.shared_join(text, text) to authenticated;
grant execute on function public.shared_answer_invite(text, boolean, text) to authenticated;
grant execute on function public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb) to authenticated;
grant execute on function public.shared_delete_expense(text) to authenticated;
grant execute on function public.shared_settle(text, text, text, bigint, text, date) to authenticated;
grant execute on function public.shared_leave(text) to authenticated;

-- Las tablas: lectura para usuarios con sesión (la RLS decide qué filas).
revoke all on public.shared_groups, public.shared_members, public.shared_expenses,
  public.shared_splits, public.shared_settlements from anon;
grant select on public.shared_groups, public.shared_members, public.shared_expenses,
  public.shared_splits, public.shared_settlements to authenticated;
