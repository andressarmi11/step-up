-- Compartidas: cada gasto se queda en la moneda en que se anotó (1.27.0).
-- Re-ejecutable. Sobre 0022, 0024 y 0026 (docs/COMPARTIDAS.md, "Monedas").
--
--  * Antes (0024) un gasto en otra moneda se convertía a la de la cuenta.
--    Ahora, con p_currency, se guarda tal cual: 20 USD entre dos son 10 USD
--    para cada uno. Cada miembro lo ve convertido a su moneda principal solo
--    en sus propios movimientos (lo hace la app, con la tasa del día).
--  * Los saldos son por moneda: "te debe 10 USD y 50.000 COP". Se salda cada
--    moneda por separado y para salir de la cuenta todas deben estar en cero.
--  * Los gastos y pagos de antes ya tienen su moneda (la de la cuenta) y no
--    cambian. Una app sin actualizar sigue llamando como antes y funciona.

-- ── Las reglas recurrentes recuerdan su moneda (null: la de la cuenta) ──
alter table public.shared_recurring add column if not exists currency text
  check (currency is null or currency ~ '^[A-Z]{3}$');

-- ── Saldo entre a y b en una moneda, del lado de a ─────────────────────
-- La misma fórmula que pairBalance() en src/domain/shared/balance.ts.
create or replace function public.shared_pair(p_group text, a text, b text, p_currency text) returns bigint
language sql stable security definer set search_path = '' as $$
  select
      coalesce((select sum(s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by = a and s.member_id = b), 0)
    - coalesce((select sum(s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by = b and s.member_id = a), 0)
    - coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and from_member = b and to_member = a), 0)
    + coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and from_member = a and to_member = b), 0)
$$;

-- ── Escribir un gasto: ahora con su moneda ─────────────────────────────
drop function if exists public.shared_put_expense(text, text, text, text, bigint, text, bigint, numeric, text, text, date, jsonb, text, uuid);
create or replace function public.shared_put_expense(
  p_group text, p_concept text, p_category_key text, p_category_name text, p_amount bigint, p_currency text,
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
    coalesce(p_currency, (select currency from public.shared_groups where id = p_group)),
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

-- ── Repeticiones: igual que 0024, con la moneda de la regla ────────────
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
      if not public.shared_splits_ok(r.group_id, r.amount, r.split_mode, r.splits)
         or not exists (
           select 1 from public.shared_members
           where id = r.paid_by and group_id = r.group_id and status <> 'left'
         ) then
        update public.shared_recurring set active = false, updated_at = now() where id = r.id;
        exit;
      end if;
      if public.shared_put_expense(
        r.group_id, r.concept, r.category_key, r.category_name, r.amount, r.currency,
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

-- ── Agregar un gasto (reemplaza la versión de 0024) ────────────────────
-- p_currency: la moneda en que se anotó; el monto y el reparto van en ella.
-- Sin él, todo como en 0024 (la moneda de la cuenta, o la conversión con
-- p_original_* de una app sin actualizar).
drop function if exists public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text);
create or replace function public.shared_add_expense(
  p_group text, p_concept text, p_category_key text, p_amount bigint, p_paid_by text,
  p_split_mode text, p_date date, p_splits jsonb,
  p_category_name text default null,
  p_original_currency text default null, p_original_amount bigint default null, p_fx_rate numeric default null,
  p_repeat text default 'none',
  p_currency text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  me text := public.shared_my_member(p_group);
  cur text := (select currency from public.shared_groups where id = p_group);
  exp_cur text := coalesce(upper(p_currency), cur);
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
     or exp_cur !~ '^[A-Z]{3}$'
     -- Moneda propia del gasto o conversión a la de la cuenta, no las dos.
     or (p_currency is not null and foreign_cur)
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
      group_id, concept, category_key, category_name, amount, currency, original_currency, original_amount, fx_rate,
      paid_by, split_mode, splits, frequency, start_date, created_by
    )
    values (
      p_group, btrim(p_concept), p_category_key, cat_name, p_amount, exp_cur, p_original_currency, p_original_amount, p_fx_rate,
      p_paid_by, p_split_mode, p_splits, p_repeat, p_date, uid
    )
    returning id into rid;
  end if;

  return public.shared_put_expense(
    p_group, p_concept, p_category_key, cat_name, p_amount, exp_cur, p_original_currency, p_original_amount, p_fx_rate,
    p_paid_by, p_split_mode, p_date, p_splits, rid, uid
  );
end;
$$;

-- ── Saldar: una moneda a la vez (reemplaza la versión de 0026) ─────────
drop function if exists public.shared_settle(text, text, text, bigint, text, date);
create or replace function public.shared_settle(
  p_group text, p_from text, p_to text, p_amount bigint, p_method text, p_date date,
  p_currency text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  me text := public.shared_my_member(p_group);
  cur text := coalesce(upper(p_currency), (select currency from public.shared_groups where id = p_group));
  owed bigint;
  sid text;
begin
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  perform 1 from public.shared_groups where id = p_group for update;
  if p_from = p_to or me not in (p_from, p_to)
     or coalesce(p_amount, 0) <= 0 or p_method not in ('transfer', 'cash', 'nequi')
     or p_date is null or p_date < date '2000-01-01' or p_date > current_date + 366
     or cur !~ '^[A-Z]{3}$'
     or (select count(*) from public.shared_members where group_id = p_group and id in (p_from, p_to)) <> 2 then
    raise exception 'shared:bad_settlement' using errcode = '22023';
  end if;
  -- Lo que `from` le debe a `to` en esa moneda, del lado de `to`.
  owed := public.shared_pair(p_group, p_to, p_from, cur);
  if p_amount > owed then raise exception 'shared:over_balance' using errcode = '22023'; end if;
  insert into public.shared_settlements (group_id, from_member, to_member, amount, currency, method, date, created_by)
  values (p_group, p_from, p_to, p_amount, cur, p_method, p_date, uid)
  returning id into sid;
  return sid;
end;
$$;

-- ── Salir: con todo en cero, en cada moneda ────────────────────────────
create or replace function public.shared_leave(p_group text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text;
begin
  perform public.shared_require_uid();
  me := public.shared_my_member(p_group);
  if me is null then return; end if;
  perform 1 from public.shared_groups where id = p_group for update;
  if exists (
    select 1
    from public.shared_members x
    cross join (
      select currency from public.shared_expenses where group_id = p_group
      union
      select currency from public.shared_settlements where group_id = p_group
    ) c
    where x.group_id = p_group and x.id <> me and public.shared_pair(p_group, me, x.id, c.currency) <> 0
  ) then
    raise exception 'shared:unsettled' using errcode = '22023';
  end if;
  update public.shared_members set status = 'left', updated_at = now() where id = me;
end;
$$;

-- ── Permisos ───────────────────────────────────────────────────────────
revoke all on function public.shared_pair(text, text, text, text) from public, anon, authenticated;
revoke all on function public.shared_put_expense(text, text, text, text, bigint, text, text, bigint, numeric, text, text, date, jsonb, text, uuid)
  from public, anon, authenticated;
revoke all on function public.shared_materialize(date) from public, anon;
revoke all on function public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text)
  from public, anon;
revoke all on function public.shared_settle(text, text, text, bigint, text, date, text) from public, anon;
revoke all on function public.shared_leave(text) from public, anon;

grant execute on function public.shared_materialize(date) to authenticated;
grant execute on function public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text)
  to authenticated;
grant execute on function public.shared_settle(text, text, text, bigint, text, date, text) to authenticated;
grant execute on function public.shared_leave(text) to authenticated;
