-- Gastos compartidos: moneda, categoría propia y gastos que se repiten.
-- Re-ejecutable. Sobre 0022 (docs/COMPARTIDAS.md).
--
--  * Moneda: el gasto se sigue guardando en la moneda de la cuenta (así los
--    saldos y los pagos no cambian), con el monto original, su moneda y la
--    tasa del día con que se convirtió, para mostrarlo ("US$50 · ≈ $200.000").
--  * Categoría: además de la clave de las categorías de siempre, el nombre
--    de la que eligió quien lo anotó. Cada miembro lo ve en su categoría con
--    ese nombre si la tiene; si no, en la de esa clave (o en "Otros").
--  * Recurrentes: una regla por gasto que se repite (semanal, quincenal,
--    mensual o anual) con el mismo reparto. shared_materialize, que la app
--    llama en cada sincronización, crea los gastos que ya llegaron a su
--    fecha; un índice único (regla, fecha) impide duplicarlos aunque dos
--    miembros sincronicen a la vez.

-- ── Columnas nuevas del gasto ──────────────────────────────────────────
alter table public.shared_expenses add column if not exists category_name text
  check (category_name is null or char_length(category_name) between 1 and 40);
alter table public.shared_expenses add column if not exists original_currency text
  check (original_currency is null or original_currency ~ '^[A-Z]{3}$');
alter table public.shared_expenses add column if not exists original_amount bigint
  check (original_amount is null or (original_amount > 0 and original_amount <= 1000000000000));
alter table public.shared_expenses add column if not exists fx_rate numeric(20, 6)
  check (fx_rate is null or fx_rate > 0);

-- ── Reglas de gastos recurrentes ───────────────────────────────────────
create table if not exists public.shared_recurring (
  id text primary key default gen_random_uuid()::text,
  group_id text not null references public.shared_groups(id) on delete cascade,
  concept text not null check (char_length(concept) between 1 and 80),
  category_key text not null check (category_key ~ '^[a-z_]{1,30}$'),
  category_name text check (category_name is null or char_length(category_name) between 1 and 40),
  amount bigint not null check (amount > 0 and amount <= 1000000000000),
  original_currency text check (original_currency is null or original_currency ~ '^[A-Z]{3}$'),
  original_amount bigint check (original_amount is null or original_amount > 0),
  fx_rate numeric(20, 6) check (fx_rate is null or fx_rate > 0),
  paid_by text not null references public.shared_members(id),
  split_mode text not null check (split_mode in ('equal', 'pct', 'exact')),
  splits jsonb not null,
  frequency text not null check (frequency in ('weekly', 'biweekly', 'monthly', 'yearly')),
  start_date date not null,
  -- La próxima repetición por crear: la 0 es el gasto con que nació la regla.
  next_n int not null default 1 check (next_n >= 1),
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shared_recurring_group_idx on public.shared_recurring (group_id) where active;

alter table public.shared_expenses add column if not exists recurring_id text
  references public.shared_recurring(id) on delete set null;
create unique index if not exists shared_expenses_recurring_date
  on public.shared_expenses (recurring_id, date) where recurring_id is not null;

alter table public.shared_recurring enable row level security;
drop policy if exists shared_recurring_select on public.shared_recurring;
create policy shared_recurring_select on public.shared_recurring
  for select using (public.shared_is_member(group_id));
revoke all on public.shared_recurring from anon;
grant select on public.shared_recurring to authenticated;

-- ── Ayudantes ──────────────────────────────────────────────────────────
-- La fecha de la repetición n. Mensual y anual cuentan desde el inicio, no
-- desde la anterior: un 31 cae el 28/29 en febrero y vuelve al 31 en marzo.
create or replace function public.shared_rec_date(p_start date, p_frequency text, p_n int) returns date
language sql immutable set search_path = '' as $$
  select case p_frequency
    when 'weekly' then p_start + 7 * p_n
    when 'biweekly' then p_start + 14 * p_n
    when 'monthly' then (p_start + make_interval(months => p_n))::date
    when 'yearly' then (p_start + make_interval(years => p_n))::date
  end
$$;

-- ¿El reparto suma el total, sin repetir a nadie y solo con miembros que no
-- han salido? (lo mismo que validaba shared_add_expense en 0022).
create or replace function public.shared_splits_ok(p_group text, p_amount bigint, p_mode text, p_splits jsonb)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  n int;
  total bigint;
  pct_total numeric;
begin
  if p_mode not in ('equal', 'pct', 'exact') or jsonb_typeof(p_splits) <> 'array' then
    return false;
  end if;
  select count(*), coalesce(sum((s ->> 'amount')::bigint), 0), coalesce(sum((s ->> 'pct')::numeric), 0)
  into n, total, pct_total
  from jsonb_array_elements(p_splits) s;
  return not (
    n = 0 or n > 50 or total <> p_amount
    or (p_mode = 'pct' and pct_total <> 100)
    or exists (select 1 from jsonb_array_elements(p_splits) s where (s ->> 'amount')::bigint < 0)
    or (select count(distinct s ->> 'member_id') from jsonb_array_elements(p_splits) s) <> n
    or exists (
      select 1 from jsonb_array_elements(p_splits) s
      where not exists (
        select 1 from public.shared_members m
        where m.id = s ->> 'member_id' and m.group_id = p_group and m.status <> 'left'
      )
    )
  );
end;
$$;

-- Escribe un gasto ya validado y su reparto. null si esa repetición ya existía.
create or replace function public.shared_put_expense(
  p_group text, p_concept text, p_category_key text, p_category_name text, p_amount bigint,
  p_original_currency text, p_original_amount bigint, p_fx_rate numeric,
  p_paid_by text, p_split_mode text, p_date date, p_splits jsonb, p_recurring text, p_created_by uuid
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  eid text;
begin
  insert into public.shared_expenses (
    group_id, concept, category_key, category_name, amount, currency, original_currency, original_amount, fx_rate,
    paid_by, split_mode, date, recurring_id, created_by
  )
  values (
    p_group, btrim(p_concept), p_category_key, p_category_name, p_amount,
    (select currency from public.shared_groups where id = p_group),
    p_original_currency, p_original_amount, p_fx_rate,
    p_paid_by, p_split_mode, p_date, p_recurring, p_created_by
  )
  on conflict (recurring_id, date) where recurring_id is not null do nothing
  returning id into eid;
  if eid is null then return null; end if;
  insert into public.shared_splits (expense_id, member_id, amount, pct)
  select eid, s ->> 'member_id', (s ->> 'amount')::bigint,
         case when p_split_mode = 'pct' then (s ->> 'pct')::numeric else null end
  from jsonb_array_elements(p_splits) s
  where (s ->> 'amount')::bigint > 0;
  return eid;
end;
$$;

-- ── Crear las repeticiones que ya llegaron ─────────────────────────────
-- p_today: el día del teléfono (las reglas viven en la hora de quien las
-- usa, no en la del servidor), acotado a ±1 día del servidor.
create or replace function public.shared_materialize(p_today date default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  today date := least(greatest(coalesce(p_today, current_date), current_date - 1), current_date + 1);
  r record;
  d date;
  n int;
  made int := 0;
begin
  for r in
    select rr.* from public.shared_recurring rr
    where rr.active
      and exists (
        select 1 from public.shared_members m
        where m.group_id = rr.group_id and m.user_id = uid and m.status = 'active'
      )
    for update of rr skip locked
  loop
    n := r.next_n;
    loop
      d := public.shared_rec_date(r.start_date, r.frequency, n);
      exit when d > today or made >= 500;
      -- Alguien del reparto (o quien paga) salió de la cuenta: la regla ya
      -- no cuadra y se detiene.
      if not public.shared_splits_ok(r.group_id, r.amount, r.split_mode, r.splits)
         or not exists (
           select 1 from public.shared_members
           where id = r.paid_by and group_id = r.group_id and status <> 'left'
         ) then
        update public.shared_recurring set active = false, updated_at = now() where id = r.id;
        exit;
      end if;
      if public.shared_put_expense(
        r.group_id, r.concept, r.category_key, r.category_name, r.amount,
        r.original_currency, r.original_amount, r.fx_rate,
        r.paid_by, r.split_mode, d, r.splits, r.id, r.created_by
      ) is not null then
        made := made + 1;
      end if;
      n := n + 1;
    end loop;
    if n <> r.next_n then
      update public.shared_recurring set next_n = n, updated_at = now() where id = r.id;
    end if;
  end loop;
  return made;
end;
$$;

-- ── Agregar un gasto (reemplaza la versión de 0022) ────────────────────
-- Los parámetros nuevos tienen valor por defecto: una app que todavía no se
-- actualizó llama con los de antes y sigue funcionando.
drop function if exists public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb);
create or replace function public.shared_add_expense(
  p_group text, p_concept text, p_category_key text, p_amount bigint, p_paid_by text,
  p_split_mode text, p_date date, p_splits jsonb,
  p_category_name text default null,
  p_original_currency text default null, p_original_amount bigint default null, p_fx_rate numeric default null,
  p_repeat text default 'none'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  me text := public.shared_my_member(p_group);
  cur text := (select currency from public.shared_groups where id = p_group);
  cat_name text := nullif(left(btrim(coalesce(p_category_name, '')), 40), '');
  foreign_cur boolean := p_original_currency is not null;
  rid text;
begin
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_concept, ''))) not between 1 and 80
     or coalesce(p_category_key, '') !~ '^[a-z_]{1,30}$'
     or coalesce(p_amount, 0) <= 0 or p_amount > 1000000000000
     or p_split_mode not in ('equal', 'pct', 'exact')
     or p_date is null or p_date < date '2000-01-01' or p_date > current_date + 366
     or coalesce(p_repeat, 'none') not in ('none', 'weekly', 'biweekly', 'monthly', 'yearly')
     -- La moneda original: las tres cosas o ninguna, y distinta de la de la cuenta.
     or (foreign_cur and (
       p_original_currency !~ '^[A-Z]{3}$' or p_original_currency = cur
       or coalesce(p_original_amount, 0) <= 0 or p_original_amount > 1000000000000
       or coalesce(p_fx_rate, 0) <= 0 or p_fx_rate > 1000000
     ))
     or (not foreign_cur and (p_original_amount is not null or p_fx_rate is not null)) then
    raise exception 'shared:bad_expense' using errcode = '22023';
  end if;
  if not exists (select 1 from public.shared_members where id = p_paid_by and group_id = p_group and status <> 'left') then
    raise exception 'shared:bad_payer' using errcode = '22023';
  end if;
  if not public.shared_splits_ok(p_group, p_amount, p_split_mode, p_splits) then
    raise exception 'shared:bad_split' using errcode = '22023';
  end if;

  if coalesce(p_repeat, 'none') <> 'none' then
    insert into public.shared_recurring (
      group_id, concept, category_key, category_name, amount, original_currency, original_amount, fx_rate,
      paid_by, split_mode, splits, frequency, start_date, created_by
    )
    values (
      p_group, btrim(p_concept), p_category_key, cat_name, p_amount, p_original_currency, p_original_amount, p_fx_rate,
      p_paid_by, p_split_mode, p_splits, p_repeat, p_date, uid
    )
    returning id into rid;
  end if;

  return public.shared_put_expense(
    p_group, p_concept, p_category_key, cat_name, p_amount, p_original_currency, p_original_amount, p_fx_rate,
    p_paid_by, p_split_mode, p_date, p_splits, rid, uid
  );
end;
$$;

-- ── Dejar de repetir ───────────────────────────────────────────────────
-- Los gastos ya creados se quedan; solo deja de crear los siguientes.
create or replace function public.shared_stop_recurring(p_recurring text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  gid text;
begin
  perform public.shared_require_uid();
  select group_id into gid from public.shared_recurring where id = p_recurring;
  if gid is null then return; end if;
  if not public.shared_is_member(gid) then raise exception 'shared:not_member' using errcode = '42501'; end if;
  update public.shared_recurring set active = false, updated_at = now() where id = p_recurring;
end;
$$;

-- ── Leer: lo de 0022 más las columnas y reglas nuevas ──────────────────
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
            'id', e.id, 'concept', e.concept, 'category_key', e.category_key, 'category_name', e.category_name,
            'amount', e.amount, 'currency', e.currency,
            'original_currency', e.original_currency, 'original_amount', e.original_amount, 'fx_rate', e.fx_rate,
            'paid_by', e.paid_by, 'split_mode', e.split_mode, 'date', e.date,
            'recurring_id', e.recurring_id, 'created_at', e.created_at,
            'splits', (
              select coalesce(jsonb_agg(jsonb_build_object('member_id', s.member_id, 'amount', s.amount, 'pct', s.pct)), '[]'::jsonb)
              from public.shared_splits s where s.expense_id = e.id
            )
          ) order by e.date desc, e.created_at desc), '[]'::jsonb)
          from public.shared_expenses e where e.group_id = g.id
        ),
        'recurring', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', r.id, 'concept', r.concept, 'frequency', r.frequency, 'start_date', r.start_date,
            'next_date', public.shared_rec_date(r.start_date, r.frequency, r.next_n)
          ) order by r.created_at), '[]'::jsonb)
          from public.shared_recurring r where r.group_id = g.id and r.active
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

-- ── Permisos ───────────────────────────────────────────────────────────
revoke all on function public.shared_rec_date(date, text, int) from public, anon;
revoke all on function public.shared_splits_ok(text, bigint, text, jsonb) from public, anon, authenticated;
revoke all on function public.shared_put_expense(text, text, text, text, bigint, text, bigint, numeric, text, text, date, jsonb, text, uuid)
  from public, anon, authenticated;
revoke all on function public.shared_materialize(date) from public, anon;
revoke all on function public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text)
  from public, anon;
revoke all on function public.shared_stop_recurring(text) from public, anon;

grant execute on function public.shared_rec_date(date, text, int) to authenticated;
grant execute on function public.shared_materialize(date) to authenticated;
grant execute on function public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text)
  to authenticated;
grant execute on function public.shared_stop_recurring(text) to authenticated;
