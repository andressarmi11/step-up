-- Compartidas: arreglos de la auditoría de flujos 2026-10-26 (hilo B).
-- Re-ejecutable y aditiva, sobre 0024, 0027, 0032, 0033 y 0035
-- (docs/COMPARTIDAS.md). Una app sin actualizar sigue funcionando.
--
--  * B2. Salir de la cuenta ya no apaga en silencio los repetidos de los
--    demás: si quien sale pagaba uno, ese se detiene; si solo participaba,
--    sale del reparto. En partes iguales se reparte de nuevo entre los que
--    quedan; en porcentaje o exacto su parte pasa a quien paga (a nadie
--    más le sube la deuda sin que lo decida).
--  * B3. Quien creó un repetido puede cambiarlo "de aquí en adelante"
--    (shared_edit_recurring), y el snapshot trae el monto y el reparto de
--    cada regla para que las próximas veces se vean como se van a anotar.
--  * B4. Solo quien anotó un movimiento lo elimina, como editar (0032); el
--    snapshot dice quién lo anotó (created_by) para nombrarlo.
--  * B5. Cada pago recuerda si fue uno que solo vale con las deudas
--    simplificadas (shared_settlements.simplified). Con alguno así, no se
--    puede apagar "Simplificar deudas" ni cambiar o apagar "Todo en una
--    moneda": dejaría deudas cruzadas que nadie puede saldar. Los pagos de
--    antes de esta migración cuentan como normales.
--  * B8. El margen de redondeo de "Todo en una moneda" cuenta solo a los
--    miembros que no han salido.

-- ── B5: el pago recuerda si fue simplificado ───────────────────────────
alter table public.shared_settlements add column if not exists simplified boolean not null default false;

-- ── B8: el margen, sin los que salieron ────────────────────────────────
create or replace function public.shared_currency_count(p_group text) returns bigint
language sql stable security definer set search_path = '' as $$
  select (select count(*) from (
    select currency from public.shared_expenses where group_id = p_group
    union
    select currency from public.shared_settlements where group_id = p_group
  ) c) * (select count(*) from public.shared_members m where m.group_id = p_group and m.status <> 'left')
$$;

-- ── B5: ¿hay pagos que solo valen simplificados? ───────────────────────
-- p_currency null: en cualquier moneda.
create or replace function public.shared_has_simplified(p_group text, p_currency text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shared_settlements
    where group_id = p_group and simplified and (p_currency is null or currency = p_currency)
  )
$$;

-- ── B5: prender o apagar "Simplificar deudas" (reemplaza la de 0032) ───
create or replace function public.shared_set_simplify(p_group text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.shared_require_uid();
  if public.shared_my_member(p_group) is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  perform 1 from public.shared_groups where id = p_group for update;
  if not coalesce(p_on, false) and public.shared_has_simplified(p_group) then
    raise exception 'shared:simplified_payments' using errcode = '22023';
  end if;
  update public.shared_groups set simplify_debts = coalesce(p_on, false) where id = p_group;
end;
$$;

-- ── B5: "Todo en una moneda" (reemplaza la de 0033) ────────────────────
-- Igual, pero con pagos simplificados en la moneda única no se apaga ni
-- se cambia de moneda (sí se agregan tasas de monedas nuevas).
create or replace function public.shared_set_settle_currency(p_group text, p_currency text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cur text := upper(nullif(btrim(coalesce(p_currency, '')), ''));
  g record;
  rates jsonb;
  c text;
  r numeric;
begin
  perform public.shared_require_uid();
  if public.shared_my_member(p_group) is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  select settle_currency, settle_rates, settle_since into g from public.shared_groups where id = p_group for update;
  if g.settle_currency is not null and cur is distinct from g.settle_currency
     and public.shared_has_simplified(p_group, g.settle_currency) then
    raise exception 'shared:simplified_payments' using errcode = '22023';
  end if;
  if cur is null then
    update public.shared_groups set settle_currency = null, settle_rates = '{}'::jsonb, settle_since = null where id = p_group;
    return;
  end if;
  if cur !~ '^[A-Z]{3}$' then raise exception 'shared:bad_currency' using errcode = '22023'; end if;
  rates := case when g.settle_currency = cur then coalesce(g.settle_rates, '{}'::jsonb) else '{}'::jsonb end;
  for c in
    select currency from public.shared_expenses where group_id = p_group
    union
    select currency from public.shared_settlements where group_id = p_group
  loop
    if c <> cur and not rates ? c then
      r := public.shared_fx_rate(c, cur);
      if r is null or r <= 0 then raise exception 'shared:no_rate' using errcode = '22023'; end if;
      rates := rates || jsonb_build_object(c, r);
    end if;
  end loop;
  update public.shared_groups set
    simplify_debts = true, settle_currency = cur, settle_rates = rates,
    settle_since = case when g.settle_currency = cur then coalesce(g.settle_since, current_date) else current_date end
  where id = p_group;
end;
$$;

-- ── B5: saldar (reemplaza la de 0033, misma firma) ─────────────────────
-- Igual que antes; además anota si el pago va más allá de lo que se deben
-- directamente (solo vale con la cuenta simplificada).
create or replace function public.shared_settle(
  p_group text, p_from text, p_to text, p_amount bigint, p_method text, p_date date,
  p_currency text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  me text := public.shared_my_member(p_group);
  cur text := coalesce(upper(p_currency), (select currency from public.shared_groups where id = p_group));
  pair bigint;
  owed bigint;
  simplified boolean;
  one_cur text;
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
  pair := public.shared_pair(p_group, p_to, p_from, cur);
  owed := pair;
  select g.simplify_debts, g.settle_currency into simplified, one_cur from public.shared_groups g where g.id = p_group;
  if simplified and one_cur is not null and cur = one_cur then
    owed := greatest(owed, least(-public.shared_net_in(p_group, p_from), public.shared_net_in(p_group, p_to))
      + public.shared_currency_count(p_group));
  elsif simplified then
    owed := greatest(owed, least(-public.shared_net(p_group, p_from, cur), public.shared_net(p_group, p_to, cur)));
  end if;
  if p_amount > owed then raise exception 'shared:over_balance' using errcode = '22023'; end if;
  insert into public.shared_settlements (group_id, from_member, to_member, amount, currency, method, date, created_by, simplified)
  values (p_group, p_from, p_to, p_amount, cur, p_method, p_date, uid, p_amount > greatest(pair, 0))
  returning id into sid;
  return sid;
end;
$$;

-- ── B2: salir (reemplaza la de 0033) ───────────────────────────────────
-- Las mismas reglas para poder salir; luego los repetidos activos:
-- los que pagaba quien sale se detienen, y de los demás sale del reparto.
create or replace function public.shared_leave(p_group text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text;
  simplified boolean;
  one_cur text;
  r record;
  rest jsonb;
  n int;
  base bigint;
  extra bigint;
  mine bigint;
  mine_pct numeric;
begin
  perform public.shared_require_uid();
  me := public.shared_my_member(p_group);
  if me is null then return; end if;
  select simplify_debts, settle_currency into simplified, one_cur from public.shared_groups where id = p_group for update;
  if simplified and one_cur is not null then
    if abs(public.shared_net_in(p_group, me)) > public.shared_currency_count(p_group)
       or exists (
         select 1 from (
           select currency from public.shared_expenses where group_id = p_group
           union
           select currency from public.shared_settlements where group_id = p_group
         ) c
         where c.currency <> one_cur
           and not ((select settle_rates from public.shared_groups where id = p_group) ? c.currency)
           and public.shared_net(p_group, me, c.currency) <> 0
       ) then
      raise exception 'shared:unsettled' using errcode = '22023';
    end if;
  elsif simplified then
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

  -- Lo que pagaba quien sale ya no se anota.
  update public.shared_recurring set active = false, updated_at = now()
  where group_id = p_group and active and paid_by = me;

  for r in
    select * from public.shared_recurring
    where group_id = p_group and active and paid_by is not null
      and exists (select 1 from jsonb_array_elements(splits) s where s ->> 'member_id' = me)
    for update
  loop
    rest := coalesce((select jsonb_agg(s order by o) from jsonb_array_elements(r.splits) with ordinality x(s, o)
                      where s ->> 'member_id' <> me), '[]'::jsonb);
    n := jsonb_array_length(rest);
    if r.split_mode = 'equal' and n > 0 then
      -- Iguales entre los que quedan; el residuo de a una unidad, quien paga primero (split.ts).
      base := r.amount / n;
      extra := r.amount - base * n;
      rest := (
        select jsonb_agg(jsonb_build_object('member_id', id, 'amount', base + case when k <= extra then 1 else 0 end) order by o)
        from (
          select s ->> 'member_id' as id, o,
                 row_number() over (order by (s ->> 'member_id') = r.paid_by desc, o) as k
          from jsonb_array_elements(rest) with ordinality x(s, o)
        ) q
      );
    else
      -- Porcentaje o exacto: su parte pasa a quien paga.
      select coalesce((s ->> 'amount')::bigint, 0), coalesce((s ->> 'pct')::numeric, 0) into mine, mine_pct
      from jsonb_array_elements(r.splits) s where s ->> 'member_id' = me limit 1;
      if exists (select 1 from jsonb_array_elements(rest) s where s ->> 'member_id' = r.paid_by) then
        rest := (
          select jsonb_agg(case when s ->> 'member_id' = r.paid_by
                   then s || jsonb_build_object('amount', (s ->> 'amount')::bigint + mine)
                        || case when r.split_mode = 'pct' then jsonb_build_object('pct', coalesce((s ->> 'pct')::numeric, 0) + mine_pct) else '{}'::jsonb end
                   else s end order by o)
          from jsonb_array_elements(rest) with ordinality x(s, o)
        );
      else
        rest := rest || jsonb_build_array(jsonb_build_object('member_id', r.paid_by, 'amount', mine)
          || case when r.split_mode = 'pct' then jsonb_build_object('pct', mine_pct) else '{}'::jsonb end);
      end if;
    end if;
    if public.shared_splits_ok(p_group, r.amount, r.split_mode, rest) then
      update public.shared_recurring set splits = rest, updated_at = now() where id = r.id;
    else
      update public.shared_recurring set active = false, updated_at = now() where id = r.id;
    end if;
  end loop;
end;
$$;

-- ── B4: eliminar, solo quien lo anotó (reemplaza la de 0027) ───────────
-- Lo anotado antes de que se guardara quién (created_by null) lo elimina
-- cualquier miembro, como antes.
create or replace function public.shared_delete_expense(p_expense text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  e record;
begin
  select x.group_id, x.created_by, x.paid_by into e from public.shared_expenses x where x.id = p_expense;
  if not found then return; end if;
  if not public.shared_is_member(e.group_id) then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if e.created_by is not null and e.created_by is distinct from uid then
    raise exception 'shared:not_creator' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.shared_members m
    where m.status = 'left' and (
      m.id = e.paid_by
      or m.id in (select member_id from public.shared_splits where expense_id = p_expense)
    )
  ) then
    raise exception 'shared:member_left' using errcode = '22023';
  end if;
  delete from public.shared_expenses where id = p_expense;
end;
$$;

-- ── B3: cambiar un repetido de aquí en adelante ────────────────────────
-- Solo quien lo creó. Lo ya anotado no cambia (eso es editar cada uno);
-- las próximas veces salen con esto. El día de la regla no cambia.
create or replace function public.shared_edit_recurring(
  p_recurring text, p_kind text, p_concept text, p_category_key text, p_amount bigint, p_paid_by text,
  p_split_mode text, p_splits jsonb,
  p_category_name text default null,
  p_currency text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  r record;
  v_kind text := coalesce(p_kind, 'expense');
  cat_name text := nullif(left(btrim(coalesce(p_category_name, '')), 40), '');
  exp_cur text;
begin
  select x.id, x.group_id, x.created_by, x.currency into r from public.shared_recurring x where x.id = p_recurring and x.active;
  if not found then raise exception 'shared:bad_expense' using errcode = '22023'; end if;
  if public.shared_my_member(r.group_id) is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if r.created_by is distinct from uid then raise exception 'shared:not_creator' using errcode = '42501'; end if;
  exp_cur := coalesce(upper(p_currency), r.currency, (select currency from public.shared_groups where id = r.group_id));
  if char_length(btrim(coalesce(p_concept, ''))) not between 1 and 80
     or coalesce(p_category_key, '') !~ '^[a-z_]{1,30}$'
     or coalesce(p_amount, 0) <= 0 or p_amount > 1000000000000
     or p_split_mode not in ('equal', 'pct', 'exact')
     or v_kind not in ('expense', 'income', 'saving', 'withdrawal')
     or exp_cur !~ '^[A-Z]{3}$' then
    raise exception 'shared:bad_expense' using errcode = '22023';
  end if;
  if p_paid_by is not null then
    if not exists (select 1 from public.shared_members where id = p_paid_by and group_id = r.group_id and status <> 'left') then
      raise exception 'shared:bad_payer' using errcode = '22023';
    end if;
    if not public.shared_splits_ok(r.group_id, p_amount, p_split_mode, p_splits) then
      raise exception 'shared:bad_split' using errcode = '22023';
    end if;
  end if;
  update public.shared_recurring set
    concept = btrim(p_concept), category_key = p_category_key, category_name = cat_name,
    amount = p_amount, currency = exp_cur, original_currency = null, original_amount = null, fx_rate = null,
    paid_by = p_paid_by, split_mode = p_split_mode, kind = v_kind,
    splits = case when p_paid_by is null then '[]'::jsonb else p_splits end,
    updated_at = now()
  where id = p_recurring;
  return p_recurring;
end;
$$;

-- ── Leer: lo de 0035, más cada regla con su monto y reparto (B3) y si
-- un pago fue simplificado (B5) ────────────────────────────────────────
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
        'settle_currency', g.settle_currency, 'settle_rates', g.settle_rates, 'settle_since', g.settle_since,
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
            'paid_by', e.paid_by, 'split_mode', e.split_mode, 'date', e.date, 'kind', e.kind,
            'recurring_id', e.recurring_id, 'created_at', e.created_at,
            'mine', e.created_by is not null and e.created_by = uid, 'created_by', e.created_by,
            'splits', (
              select coalesce(jsonb_agg(jsonb_build_object('member_id', s.member_id, 'amount', s.amount, 'pct', s.pct)), '[]'::jsonb)
              from public.shared_splits s where s.expense_id = e.id and e.paid_by is not null
            )
          ) order by e.date desc, e.created_at desc), '[]'::jsonb)
          from public.shared_expenses e where e.group_id = g.id
        ),
        'recurring', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', r.id, 'concept', r.concept, 'frequency', r.frequency, 'start_date', r.start_date,
            'next_date', public.shared_rec_date(r.start_date, r.frequency, r.next_n),
            'category_key', r.category_key, 'category_name', r.category_name,
            'amount', r.amount, 'currency', coalesce(r.currency, g.currency),
            'paid_by', r.paid_by, 'split_mode', r.split_mode, 'kind', r.kind,
            'splits', case when r.paid_by is null then '[]'::jsonb else r.splits end,
            'mine', r.created_by is not null and r.created_by = uid
          ) order by r.created_at), '[]'::jsonb)
          from public.shared_recurring r where r.group_id = g.id and r.active
        ),
        'settlements', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', t.id, 'from', t.from_member, 'to', t.to_member, 'amount', t.amount, 'currency', t.currency,
            'method', t.method, 'date', t.date, 'created_at', t.created_at, 'simplified', t.simplified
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

-- Ayudantes solo para el servidor; lo demás, solo con sesión.
revoke all on function public.shared_has_simplified(text, text) from public, anon, authenticated;
revoke all on function public.shared_currency_count(text) from public, anon, authenticated;
revoke all on function public.shared_set_simplify(text, boolean) from public, anon;
revoke all on function public.shared_set_settle_currency(text, text) from public, anon;
revoke all on function public.shared_settle(text, text, text, bigint, text, date, text) from public, anon;
revoke all on function public.shared_leave(text) from public, anon;
revoke all on function public.shared_delete_expense(text) from public, anon;
revoke all on function public.shared_edit_recurring(text, text, text, text, bigint, text, text, jsonb, text, text) from public, anon;
revoke all on function public.shared_snapshot() from public, anon;
grant execute on function public.shared_set_simplify(text, boolean) to authenticated;
grant execute on function public.shared_set_settle_currency(text, text) to authenticated;
grant execute on function public.shared_settle(text, text, text, bigint, text, date, text) to authenticated;
grant execute on function public.shared_leave(text) to authenticated;
grant execute on function public.shared_delete_expense(text) to authenticated;
grant execute on function public.shared_edit_recurring(text, text, text, text, bigint, text, text, jsonb, text, text) to authenticated;
grant execute on function public.shared_snapshot() to authenticated;
