-- Deshace 0069 (congelar cuentas compartidas): devuelve cada función a su
-- última versión anterior y borra las tablas nuevas (se pierde el historial
-- de congelamientos). Lo dormido vuelve a contar.
begin;
drop function if exists public.shared_add_movement(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text, text);
drop function if exists public.shared_edit_movement(text, text, text, text, bigint, text, text, date, jsonb, text, text);
drop function if exists public.shared_delete_expense(text);
drop function if exists public.shared_edit_recurring(text, text, text, text, bigint, text, text, jsonb, text, text);
alter function public.shared_add_movement_0035(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text, text) rename to shared_add_movement;
alter function public.shared_edit_movement_0035(text, text, text, text, bigint, text, text, date, jsonb, text, text) rename to shared_edit_movement;
alter function public.shared_delete_expense_0039(text) rename to shared_delete_expense;
alter function public.shared_edit_recurring_0039(text, text, text, text, bigint, text, text, jsonb, text, text) rename to shared_edit_recurring;
grant execute on function public.shared_add_movement(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text, text) to authenticated;
grant execute on function public.shared_edit_movement(text, text, text, text, bigint, text, text, date, jsonb, text, text) to authenticated;
grant execute on function public.shared_delete_expense(text) to authenticated;
grant execute on function public.shared_edit_recurring(text, text, text, text, bigint, text, text, jsonb, text, text) to authenticated;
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
        'settle_day', g.settle_day,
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
drop function if exists public.shared_freeze(text, date);
drop function if exists public.shared_thaw(text, date);
drop function if exists public.shared_notice_targets(int);
drop function if exists public.shared_freeze_day(date);
drop function if exists public.shared_dormant(text, date);
drop function if exists public.shared_frozen(text);
drop table if exists public.shared_notices;
drop table if exists public.shared_freezes;
commit;
