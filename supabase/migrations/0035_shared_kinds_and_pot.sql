-- Compartidas: ingresos, ahorros y la cuenta compartida como quien paga (1.0.0).
-- Re-ejecutable. Sobre 0024, 0029, 0032 y 0033 (docs/COMPARTIDAS.md, "Tipos").
--
--  * Cada movimiento tiene su tipo: gasto, ingreso, ahorro o sacar del
--    ahorro (kind). Lo de antes queda como gasto.
--  * Gasto y ahorro salen de quien los paga: los demás le deben su parte,
--    como siempre. Ingreso y sacar entran a quien los recibe: él les debe
--    su parte a los demás. shared_sign() da ese sentido: +1 o -1.
--  * paid_by null = la cuenta compartida (el fondo común): no toca las
--    finanzas de nadie ni crea deudas, y no tiene reparto.
--  * Este archivo no borra filas: editar uno del fondo pasa por
--    shared_edit_expense (0032), que reescribe el reparto, y luego le quita
--    quien pagó; su reparto viejo se ignora en todas partes.
--  * Sin quitar funciones (el conector de Supabase pide confirmar un `drop`
--    y se cuelga): las nuevas son shared_add_movement y shared_edit_movement,
--    y shared_put_expense gana una versión con p_kind al lado de la de 0029.
--    Una app sin actualizar sigue con shared_add_expense y funciona (gastos).

alter table public.shared_expenses add column if not exists kind text not null default 'expense'
  check (kind in ('expense', 'income', 'saving', 'withdrawal'));
alter table public.shared_expenses alter column paid_by drop not null;
alter table public.shared_recurring add column if not exists kind text not null default 'expense'
  check (kind in ('expense', 'income', 'saving', 'withdrawal'));
alter table public.shared_recurring alter column paid_by drop not null;

-- +1: sale de quien paga (gasto, ahorro). -1: le entra (ingreso, sacar).
create or replace function public.shared_sign(p_kind text) returns integer
language sql immutable set search_path = '' as $$
  select case when p_kind in ('income', 'withdrawal') then -1 else 1 end
$$;

-- ── Saldo entre a y b (reemplaza la de 0029, misma firma) ──────────────
create or replace function public.shared_pair(p_group text, a text, b text, p_currency text) returns bigint
language sql stable security definer set search_path = '' as $$
  select
      coalesce((select sum(public.shared_sign(e.kind) * s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by = a and s.member_id = b), 0)
    - coalesce((select sum(public.shared_sign(e.kind) * s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by = b and s.member_id = a), 0)
    - coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and from_member = b and to_member = a), 0)
    + coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and from_member = a and to_member = b), 0)
$$;

-- ── Neto de un miembro (reemplaza la de 0032, misma firma) ─────────────
create or replace function public.shared_net(p_group text, p_member text, p_currency text) returns bigint
language sql stable security definer set search_path = '' as $$
  select
      coalesce((select sum(public.shared_sign(e.kind) * s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by = p_member), 0)
    - coalesce((select sum(public.shared_sign(e.kind) * s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by is not null and s.member_id = p_member), 0)
    + coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and from_member = p_member), 0)
    - coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and to_member = p_member), 0)
$$;

-- ── Escribir un movimiento ya validado: con su tipo ────────────────────
create or replace function public.shared_put_expense(
  p_group text, p_concept text, p_category_key text, p_category_name text, p_amount bigint, p_currency text,
  p_original_currency text, p_original_amount bigint, p_fx_rate numeric,
  p_paid_by text, p_split_mode text, p_date date, p_splits jsonb, p_recurring text, p_created_by uuid,
  p_kind text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  eid text;
begin
  insert into public.shared_expenses (
    group_id, concept, category_key, category_name, amount, currency, original_currency, original_amount, fx_rate,
    paid_by, split_mode, date, recurring_id, created_by, kind
  )
  values (
    p_group, btrim(p_concept), p_category_key, p_category_name, p_amount,
    coalesce(p_currency, (select currency from public.shared_groups where id = p_group)),
    p_original_currency, p_original_amount, p_fx_rate,
    p_paid_by, p_split_mode, p_date, p_recurring, p_created_by, coalesce(p_kind, 'expense')
  )
  on conflict (recurring_id, date) where recurring_id is not null do nothing
  returning id into eid;
  if eid is null then return null; end if;
  -- Del fondo común: sin reparto.
  if p_paid_by is not null then
    insert into public.shared_splits (expense_id, member_id, amount, pct)
    select eid, s ->> 'member_id', (s ->> 'amount')::bigint,
           case when p_split_mode = 'pct' then (s ->> 'pct')::numeric else null end
    from jsonb_array_elements(p_splits) s
    where (s ->> 'amount')::bigint > 0;
  end if;
  return eid;
end;
$$;

-- ── Repeticiones: con el tipo de la regla, y las del fondo común ───────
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
      if r.paid_by is not null and (
           not public.shared_splits_ok(r.group_id, r.amount, r.split_mode, r.splits)
           or not exists (
             select 1 from public.shared_members
             where id = r.paid_by and group_id = r.group_id and status <> 'left'
           )
         ) then
        update public.shared_recurring set active = false, updated_at = now() where id = r.id;
        exit;
      end if;
      if public.shared_put_expense(
        r.group_id, r.concept, r.category_key, r.category_name, r.amount, r.currency,
        r.original_currency, r.original_amount, r.fx_rate,
        r.paid_by, r.split_mode, d, r.splits, r.id, r.created_by, r.kind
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

-- ── Agregar: lo de shared_add_expense (0029) con p_kind, y p_paid_by null = el fondo ─
create or replace function public.shared_add_movement(
  p_group text, p_concept text, p_category_key text, p_amount bigint, p_paid_by text,
  p_split_mode text, p_date date, p_splits jsonb,
  p_category_name text default null,
  p_original_currency text default null, p_original_amount bigint default null, p_fx_rate numeric default null,
  p_repeat text default 'none',
  p_currency text default null,
  p_kind text default 'expense'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  me text := public.shared_my_member(p_group);
  cur text := (select currency from public.shared_groups where id = p_group);
  exp_cur text := coalesce(upper(p_currency), cur);
  cat_name text := nullif(left(btrim(coalesce(p_category_name, '')), 40), '');
  foreign_cur boolean := p_original_currency is not null;
  v_kind text := coalesce(p_kind, 'expense');
  rid text;
begin
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_concept, ''))) not between 1 and 80
     or coalesce(p_category_key, '') !~ '^[a-z_]{1,30}$'
     or coalesce(p_amount, 0) <= 0 or p_amount > 1000000000000
     or p_split_mode not in ('equal', 'pct', 'exact')
     or p_date is null or p_date < date '2000-01-01' or p_date > current_date + 366
     or coalesce(p_repeat, 'none') not in ('none', 'weekly', 'biweekly', 'monthly', 'yearly')
     or v_kind not in ('expense', 'income', 'saving', 'withdrawal')
     or exp_cur !~ '^[A-Z]{3}$'
     or (p_currency is not null and foreign_cur)
     or (foreign_cur and (
       p_original_currency !~ '^[A-Z]{3}$' or p_original_currency = cur
       or coalesce(p_original_amount, 0) <= 0 or p_original_amount > 1000000000000
       or coalesce(p_fx_rate, 0) <= 0 or p_fx_rate > 1000000
     ))
     or (not foreign_cur and (p_original_amount is not null or p_fx_rate is not null)) then
    raise exception 'shared:bad_expense' using errcode = '22023';
  end if;
  if p_paid_by is not null then
    if not exists (select 1 from public.shared_members where id = p_paid_by and group_id = p_group and status <> 'left') then
      raise exception 'shared:bad_payer' using errcode = '22023';
    end if;
    if not public.shared_splits_ok(p_group, p_amount, p_split_mode, p_splits) then
      raise exception 'shared:bad_split' using errcode = '22023';
    end if;
  end if;

  if coalesce(p_repeat, 'none') <> 'none' then
    insert into public.shared_recurring (
      group_id, concept, category_key, category_name, amount, currency, original_currency, original_amount, fx_rate,
      paid_by, split_mode, splits, frequency, start_date, created_by, kind
    )
    values (
      p_group, btrim(p_concept), p_category_key, cat_name, p_amount, exp_cur, p_original_currency, p_original_amount, p_fx_rate,
      p_paid_by, p_split_mode, case when p_paid_by is null then '[]'::jsonb else p_splits end, p_repeat, p_date, uid, v_kind
    )
    returning id into rid;
  end if;

  return public.shared_put_expense(
    p_group, p_concept, p_category_key, cat_name, p_amount, exp_cur, p_original_currency, p_original_amount, p_fx_rate,
    p_paid_by, p_split_mode, p_date, p_splits, rid, uid, v_kind
  );
end;
$$;

-- ── Editar con tipo y con el fondo común ───────────────────────────────
-- Pasa por shared_edit_expense (0032: quién puede, validación y reparto).
-- Del fondo: se reescribe con quien edita como pagador y luego se le quita.
create or replace function public.shared_edit_movement(
  p_expense text, p_kind text, p_concept text, p_category_key text, p_amount bigint, p_paid_by text,
  p_split_mode text, p_date date, p_splits jsonb,
  p_category_name text default null,
  p_currency text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  gid text := (select group_id from public.shared_expenses where id = p_expense);
  me text := public.shared_my_member(gid);
  v_kind text := coalesce(p_kind, 'expense');
begin
  if v_kind not in ('expense', 'income', 'saving', 'withdrawal') then
    raise exception 'shared:bad_expense' using errcode = '22023';
  end if;
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if p_paid_by is null then
    perform public.shared_edit_expense(
      p_expense, p_concept, p_category_key, p_amount, me, 'exact', p_date,
      jsonb_build_array(jsonb_build_object('member_id', me, 'amount', p_amount)),
      p_category_name, p_currency
    );
  else
    perform public.shared_edit_expense(
      p_expense, p_concept, p_category_key, p_amount, p_paid_by, p_split_mode, p_date, p_splits,
      p_category_name, p_currency
    );
  end if;
  update public.shared_expenses set kind = v_kind, paid_by = p_paid_by where id = p_expense;
  return p_expense;
end;
$$;

-- ── Leer: lo de 0033 más el tipo; los del fondo sin reparto ───────────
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
            'mine', e.created_by is not null and e.created_by = uid,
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
revoke all on function public.shared_sign(text) from public, anon, authenticated;
revoke all on function public.shared_pair(text, text, text, text) from public, anon, authenticated;
revoke all on function public.shared_net(text, text, text) from public, anon, authenticated;
revoke all on function public.shared_put_expense(text, text, text, text, bigint, text, text, bigint, numeric, text, text, date, jsonb, text, uuid, text)
  from public, anon, authenticated;
revoke all on function public.shared_materialize(date) from public, anon;
revoke all on function public.shared_add_movement(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text, text)
  from public, anon;
revoke all on function public.shared_edit_movement(text, text, text, text, bigint, text, text, date, jsonb, text, text) from public, anon;
revoke all on function public.shared_snapshot() from public, anon;

grant execute on function public.shared_materialize(date) to authenticated;
grant execute on function public.shared_add_movement(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text, text)
  to authenticated;
grant execute on function public.shared_edit_movement(text, text, text, text, bigint, text, text, date, jsonb, text, text) to authenticated;
grant execute on function public.shared_snapshot() to authenticated;
