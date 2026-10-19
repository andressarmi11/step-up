-- Compartidas: editar un gasto y "Simplificar deudas" (1.0.0). Re-ejecutable
-- y aditiva: sobre 0022, 0024, 0027, 0028 y 0029 (docs/COMPARTIDAS.md).
--
--  * Quien anotó un gasto (shared_expenses.created_by) puede editarlo:
--    concepto, monto, moneda, categoría, fecha, quién pagó y el reparto.
--    Las mismas reglas que agregar (shared_add_expense) y que eliminar
--    (shared_delete_expense): si alguien del gasto ya salió, se queda.
--  * Cada cuenta puede simplificar deudas (shared_groups.simplify_debts):
--    la app propone el mínimo de pagos a partir del saldo neto de cada
--    miembro por moneda (src/domain/shared/simplify.ts). Los gastos no
--    cambian; solo cuáles pagos se sugieren. Cualquier miembro activo la
--    prende o la apaga, y todos la ven igual.
--  * Con la opción prendida, un pago puede ir a quien la app propone aunque
--    no se deban directamente (hasta lo que el que paga debe en neto y lo
--    que el que recibe tiene a favor), y se puede salir con el neto en cero
--    en cada moneda.
--  * Una app sin actualizar no ve nada nuevo y todo le funciona como antes.

-- ── La opción, por cuenta ──────────────────────────────────────────────
alter table public.shared_groups add column if not exists simplify_debts boolean not null default false;

-- ── El saldo neto de un miembro en una moneda ──────────────────────────
-- Positivo: la cuenta le debe; negativo: debe. Es la suma de shared_pair()
-- con cada uno de los demás (memberNets() en src/domain/shared/simplify.ts).
create or replace function public.shared_net(p_group text, p_member text, p_currency text) returns bigint
language sql stable security definer set search_path = '' as $$
  select
      coalesce((select sum(s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by = p_member), 0)
    - coalesce((select sum(s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and s.member_id = p_member), 0)
    + coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and from_member = p_member), 0)
    - coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and to_member = p_member), 0)
$$;

-- ── Prender o apagar "Simplificar deudas" ──────────────────────────────
create or replace function public.shared_set_simplify(p_group text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.shared_require_uid();
  if public.shared_my_member(p_group) is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  update public.shared_groups set simplify_debts = coalesce(p_on, false) where id = p_group;
end;
$$;

-- ── Editar un gasto: solo quien lo anotó ───────────────────────────────
-- Valida como shared_add_expense (0029) y reemplaza el reparto. La moneda
-- es la del gasto (sin conversión: la de 0024 se quita al editar). Una
-- repetición sigue siendo de su regla; la regla no cambia.
create or replace function public.shared_edit_expense(
  p_expense text, p_concept text, p_category_key text, p_amount bigint, p_paid_by text,
  p_split_mode text, p_date date, p_splits jsonb,
  p_category_name text default null,
  p_currency text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  e record;
  exp_cur text;
  cat_name text := nullif(left(btrim(coalesce(p_category_name, '')), 40), '');
begin
  select x.id, x.group_id, x.created_by, x.paid_by, x.currency, x.recurring_id, x.date
  into e from public.shared_expenses x where x.id = p_expense;
  if not found then raise exception 'shared:bad_expense' using errcode = '22023'; end if;
  if public.shared_my_member(e.group_id) is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if e.created_by is distinct from uid then raise exception 'shared:not_creator' using errcode = '42501'; end if;
  perform 1 from public.shared_groups where id = e.group_id for update;
  -- Lo mismo que shared_delete_expense (0027): con alguien que ya salió, se queda.
  if exists (
    select 1 from public.shared_members m
    where m.status = 'left' and (
      m.id = e.paid_by or m.id in (select member_id from public.shared_splits where expense_id = p_expense)
    )
  ) then
    raise exception 'shared:member_left' using errcode = '22023';
  end if;
  exp_cur := coalesce(upper(p_currency), e.currency);
  if char_length(btrim(coalesce(p_concept, ''))) not between 1 and 80
     or coalesce(p_category_key, '') !~ '^[a-z_]{1,30}$'
     or coalesce(p_amount, 0) <= 0 or p_amount > 1000000000000
     or p_split_mode not in ('equal', 'pct', 'exact')
     or p_date is null or p_date < date '2000-01-01' or p_date > current_date + 366
     or exp_cur !~ '^[A-Z]{3}$'
     -- Dos repeticiones de la misma regla no caen el mismo día.
     or (e.recurring_id is not null and p_date <> e.date and exists (
       select 1 from public.shared_expenses o where o.recurring_id = e.recurring_id and o.date = p_date and o.id <> e.id
     )) then
    raise exception 'shared:bad_expense' using errcode = '22023';
  end if;
  if not exists (select 1 from public.shared_members where id = p_paid_by and group_id = e.group_id and status <> 'left') then
    raise exception 'shared:bad_payer' using errcode = '22023';
  end if;
  if not public.shared_splits_ok(e.group_id, p_amount, p_split_mode, p_splits) then
    raise exception 'shared:bad_split' using errcode = '22023';
  end if;

  update public.shared_expenses set
    concept = btrim(p_concept), category_key = p_category_key, category_name = cat_name,
    amount = p_amount, currency = exp_cur, original_currency = null, original_amount = null, fx_rate = null,
    paid_by = p_paid_by, split_mode = p_split_mode, date = p_date, updated_at = now()
  where id = p_expense;
  delete from public.shared_splits where expense_id = p_expense;
  insert into public.shared_splits (expense_id, member_id, amount, pct)
  select p_expense, s ->> 'member_id', (s ->> 'amount')::bigint,
         case when p_split_mode = 'pct' then (s ->> 'pct')::numeric else null end
  from jsonb_array_elements(p_splits) s
  where (s ->> 'amount')::bigint > 0;
  return p_expense;
end;
$$;

-- ── Saldar (reemplaza la versión de 0029, misma firma) ─────────────────
-- Igual que antes, y con la cuenta simplificada también vale el pago que
-- la app propone: hasta lo que `from` debe en neto y lo que `to` tiene a
-- favor en esa moneda.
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
  if (select simplify_debts from public.shared_groups where id = p_group) then
    owed := greatest(owed, least(-public.shared_net(p_group, p_from, cur), public.shared_net(p_group, p_to, cur)));
  end if;
  if p_amount > owed then raise exception 'shared:over_balance' using errcode = '22023'; end if;
  insert into public.shared_settlements (group_id, from_member, to_member, amount, currency, method, date, created_by)
  values (p_group, p_from, p_to, p_amount, cur, p_method, p_date, uid)
  returning id into sid;
  return sid;
end;
$$;

-- ── Salir (reemplaza la versión de 0029) ───────────────────────────────
-- Sin simplificar, todo en cero con cada uno, como antes. Simplificada,
-- basta el neto en cero en cada moneda: es lo que la cuenta muestra.
create or replace function public.shared_leave(p_group text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text;
  simplified boolean;
begin
  perform public.shared_require_uid();
  me := public.shared_my_member(p_group);
  if me is null then return; end if;
  select simplify_debts into simplified from public.shared_groups where id = p_group for update;
  if simplified then
    if exists (
      select 1 from (
        select currency from public.shared_expenses where group_id = p_group
        union
        select currency from public.shared_settlements where group_id = p_group
      ) c
      where public.shared_net(p_group, me, c.currency) <> 0
    ) then
      raise exception 'shared:unsettled' using errcode = '22023';
    end if;
  elsif exists (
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

-- ── Leer: lo de 0028 más la opción y qué gastos anoté yo ───────────────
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
        'simplify_debts', g.simplify_debts,
        'members', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', x.id, 'user_id', x.user_id, 'email', x.email, 'display_name', x.display_name,
            'role', x.role, 'status', x.status,
            'pay_info', case when x.status = 'active' and p.pay_account is not null and p.pay_bank is not null then
              jsonb_build_object('bank', p.pay_bank, 'account_type', p.pay_account_type, 'number', p.pay_account)
            end
          ) order by x.created_at, x.id), '[]'::jsonb)
          from public.shared_members x
          left join public.settings p on p.user_id = x.user_id
          where x.group_id = g.id
        ),
        'expenses', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', e.id, 'concept', e.concept, 'category_key', e.category_key, 'category_name', e.category_name,
            'amount', e.amount, 'currency', e.currency,
            'original_currency', e.original_currency, 'original_amount', e.original_amount, 'fx_rate', e.fx_rate,
            'paid_by', e.paid_by, 'split_mode', e.split_mode, 'date', e.date,
            'recurring_id', e.recurring_id, 'created_at', e.created_at,
            'mine', e.created_by is not null and e.created_by = uid,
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
revoke all on function public.shared_net(text, text, text) from public, anon, authenticated;
revoke all on function public.shared_set_simplify(text, boolean) from public, anon;
revoke all on function public.shared_edit_expense(text, text, text, bigint, text, text, date, jsonb, text, text) from public, anon;
revoke all on function public.shared_settle(text, text, text, bigint, text, date, text) from public, anon;
revoke all on function public.shared_leave(text) from public, anon;
revoke all on function public.shared_snapshot() from public, anon;

grant execute on function public.shared_set_simplify(text, boolean) to authenticated;
grant execute on function public.shared_edit_expense(text, text, text, bigint, text, text, date, jsonb, text, text) to authenticated;
grant execute on function public.shared_settle(text, text, text, bigint, text, date, text) to authenticated;
grant execute on function public.shared_leave(text) to authenticated;
grant execute on function public.shared_snapshot() to authenticated;
