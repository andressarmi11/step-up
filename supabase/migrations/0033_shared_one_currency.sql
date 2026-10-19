-- Compartidas: "Simplificar deudas" en una sola moneda (1.0.0). Re-ejecutable
-- y aditiva, sobre 0032 (docs/COMPARTIDAS.md).
--
--  * Con la cuenta simplificada, cualquier miembro activo puede pedir "Todo
--    en una moneda" (shared_groups.settle_currency). Lo que se deben en las
--    otras monedas se convierte con la tasa del día (fx_rates) y esa tasa
--    queda fija en shared_groups.settle_rates: los saldos no se mueven con
--    el dólar. Una moneda que llega después se agrega con la tasa de ese día.
--  * El saldo de cada uno es la suma convertida de sus saldos por moneda
--    (convertedNets() en src/domain/shared/simplify.ts), y se salda en esa
--    moneda. Los gastos no cambian.
--  * Una app sin actualizar no ve nada nuevo y todo le funciona como antes.

alter table public.shared_groups add column if not exists settle_currency text
  check (settle_currency is null or settle_currency ~ '^[A-Z]{3}$');
alter table public.shared_groups add column if not exists settle_rates jsonb not null default '{}'::jsonb;
alter table public.shared_groups add column if not exists settle_since date;

-- Unidades mínimas de una moneda: 1 sin centavos, 100 con (shared/money.ts).
create or replace function public.shared_scale(p_currency text) returns integer
language sql immutable set search_path = '' as $$
  select case when p_currency in ('COP', 'CLP', 'ARS') then 1 else 100 end
$$;

-- Cuántas unidades de `p_to` vale una de `p_from`, con la tasa más reciente.
create or replace function public.shared_fx_rate(p_from text, p_to text) returns numeric
language sql stable security definer set search_path = '' as $$
  select (case when r.base = p_to then 1 else (r.rates ->> p_to)::numeric end)
       / nullif(case when r.base = p_from then 1 else (r.rates ->> p_from)::numeric end, 0)
  from public.fx_rates r
  where (r.base = p_to or r.rates ? p_to) and (r.base = p_from or r.rates ? p_from)
  order by r.fetched_on desc, (r.base in (p_from, p_to)) desc
  limit 1
$$;

-- El margen del redondeo: media unidad por persona y por moneda convertida,
-- redondeado hacia arriba (monedas con movimiento × miembros).
create or replace function public.shared_currency_count(p_group text) returns bigint
language sql stable security definer set search_path = '' as $$
  select (select count(*) from (
    select currency from public.shared_expenses where group_id = p_group
    union
    select currency from public.shared_settlements where group_id = p_group
  ) c) * (select count(*) from public.shared_members m where m.group_id = p_group)
$$;

-- El saldo neto de un miembro en la moneda única, con las tasas fijas.
-- Una moneda sin tasa todavía no entra (se ve aparte).
create or replace function public.shared_net_in(p_group text, p_member text) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(round(
           public.shared_net(p_group, p_member, c.currency)::numeric / public.shared_scale(c.currency)
           * case when c.currency = g.settle_currency then 1 else (g.settle_rates ->> c.currency)::numeric end
           * public.shared_scale(g.settle_currency)
         )), 0)::bigint
  from public.shared_groups g
  cross join (
    select currency from public.shared_expenses where group_id = p_group
    union
    select currency from public.shared_settlements where group_id = p_group
  ) c
  where g.id = p_group and g.settle_currency is not null
    and (c.currency = g.settle_currency or g.settle_rates ? c.currency)
$$;

-- ── Prender, cambiar o apagar "Todo en una moneda" ─────────────────────
-- Con la misma moneda, solo agrega la tasa de las monedas que no la tenían.
-- Con otra, toma todas las tasas de nuevo. Con null, la apaga.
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

-- ── Saldar (reemplaza la de 0032, misma firma) ─────────────────────────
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
  owed := public.shared_pair(p_group, p_to, p_from, cur);
  select simplify_debts, settle_currency into simplified, one_cur from public.shared_groups where id = p_group;
  if simplified and one_cur is not null and cur = one_cur then
    -- Todo en una moneda (0033): lo que `from` debe en total y `to` tiene a
    -- favor, convertido, más el margen del redondeo.
    owed := greatest(owed, least(-public.shared_net_in(p_group, p_from), public.shared_net_in(p_group, p_to))
      + public.shared_currency_count(p_group));
  elsif simplified then
    owed := greatest(owed, least(-public.shared_net(p_group, p_from, cur), public.shared_net(p_group, p_to, cur)));
  end if;
  if p_amount > owed then raise exception 'shared:over_balance' using errcode = '22023'; end if;
  insert into public.shared_settlements (group_id, from_member, to_member, amount, currency, method, date, created_by)
  values (p_group, p_from, p_to, p_amount, cur, p_method, p_date, uid)
  returning id into sid;
  return sid;
end;
$$;

-- ── Salir (reemplaza la de 0032) ───────────────────────────────────────
-- Sin simplificar, todo en cero con cada uno, como antes. Simplificada,
-- basta el neto en cero en cada moneda: es lo que la cuenta muestra.
create or replace function public.shared_leave(p_group text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text;
  simplified boolean;
  one_cur text;
begin
  perform public.shared_require_uid();
  me := public.shared_my_member(p_group);
  if me is null then return; end if;
  select simplify_debts, settle_currency into simplified, one_cur from public.shared_groups where id = p_group for update;
  if simplified and one_cur is not null then
    -- Todo en una moneda (0033): el total convertido en cero (con el margen
    -- del redondeo), y en cero cada moneda que aún no tenga tasa.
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
end;
$$;

-- ── Leer: lo de 0032 más la moneda única y sus tasas ──────────────────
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
revoke all on function public.shared_fx_rate(text, text) from public, anon, authenticated;
revoke all on function public.shared_currency_count(text) from public, anon, authenticated;
revoke all on function public.shared_net_in(text, text) from public, anon, authenticated;
revoke all on function public.shared_set_settle_currency(text, text) from public, anon;
revoke all on function public.shared_settle(text, text, text, bigint, text, date, text) from public, anon;
revoke all on function public.shared_leave(text) from public, anon;
revoke all on function public.shared_snapshot() from public, anon;

grant execute on function public.shared_set_settle_currency(text, text) to authenticated;
grant execute on function public.shared_settle(text, text, text, bigint, text, date, text) to authenticated;
grant execute on function public.shared_leave(text) to authenticated;
grant execute on function public.shared_snapshot() to authenticated;
