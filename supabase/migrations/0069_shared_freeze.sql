-- 0069 · Congelar una cuenta compartida (Root, 2026-12-11)
--
-- Mientras una cuenta está congelada no nace ninguna deuda nueva, no corre
-- lo que se repite y nadie puede agregar, editar ni borrar movimientos.
-- Al descongelar todo sigue desde ese día, sin cobrar lo que habría tocado
-- mientras estuvo congelada. Plan y revisión de la mesa de sabios:
-- /mnt/project-files/compartidas-congelar/.
--
-- Una sola regla para el dinero: un movimiento cuenta si su fecha no es un
-- "día congelado". Los días congelados son los que quedan estrictamente
-- entre el día en que se congeló (from_date) y el día en que se descongeló
-- (to_date); esos dos días cuentan normal. Los pagos (saldar) nunca quedan
-- dormidos y se pueden hacer con la cuenta congelada (lo de antes se debe).
--
-- Solo agrega: dos tablas, funciones nuevas, y nuevas versiones de
-- shared_pair, shared_net, shared_materialize y shared_snapshot. Las
-- entradas que escriben (agregar, editar, borrar, editar repetido) quedan
-- igual por dentro: se renombran a *_0035/*_0039 y una envoltura con el
-- nombre de siempre revisa la congelación antes de llamarlas.
-- Deshacer: /mnt/project-files/compartidas-congelar/deshacer-0069.sql.

create table if not exists public.shared_freezes (
  id text primary key default gen_random_uuid()::text,
  group_id text not null references public.shared_groups(id) on delete cascade,
  from_date date not null,
  to_date date,
  frozen_by text references public.shared_members(id) on delete set null,
  thawed_by text references public.shared_members(id) on delete set null,
  created_at timestamptz not null default now(),
  check (to_date is null or to_date >= from_date)
);
create unique index if not exists shared_freezes_open on public.shared_freezes (group_id) where to_date is null;
create index if not exists shared_freezes_group_idx on public.shared_freezes (group_id, from_date);
alter table public.shared_freezes enable row level security;

-- Avisos por push a los demás miembros ("Mateo congeló Hogar"): los manda
-- send-reminders en su corrida de cada 10 minutos.
create table if not exists public.shared_notices (
  id bigint generated always as identity primary key,
  group_id text not null references public.shared_groups(id) on delete cascade,
  actor text references public.shared_members(id) on delete set null,
  kind text not null check (kind in ('freeze', 'thaw')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists shared_notices_unsent on public.shared_notices (created_at) where sent_at is null;
alter table public.shared_notices enable row level security;

-- ── Reglas ────────────────────────────────────────────────────────────────
create or replace function public.shared_dormant(p_group text, p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shared_freezes f
    where f.group_id = p_group and p_date > f.from_date and (f.to_date is null or p_date < f.to_date)
  )
$$;

create or replace function public.shared_frozen(p_group text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shared_freezes f where f.group_id = p_group and f.to_date is null)
$$;

-- El día de quien congela o descongela (Colombia va 5 horas detrás del
-- servidor), con tope de un día, como shared_materialize.
create or replace function public.shared_freeze_day(p_today date) returns date
language sql stable set search_path = '' as $$
  select least(greatest(coalesce(p_today, current_date), current_date - 1), current_date + 1)
$$;

-- ── Saldos sin lo dormido (de ellas dependen saldar, salir y sacar) ───────
create or replace function public.shared_pair(p_group text, a text, b text, p_currency text) returns bigint
language sql stable security definer set search_path = '' as $$
  select
      coalesce((select sum(public.shared_sign(e.kind) * s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by = a and s.member_id = b
                  and not public.shared_dormant(e.group_id, e.date)), 0)
    - coalesce((select sum(public.shared_sign(e.kind) * s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by = b and s.member_id = a
                  and not public.shared_dormant(e.group_id, e.date)), 0)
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
                where e.group_id = p_group and e.currency = p_currency and e.paid_by = p_member
                  and not public.shared_dormant(e.group_id, e.date)), 0)
    - coalesce((select sum(public.shared_sign(e.kind) * s.amount) from public.shared_expenses e
                join public.shared_splits s on s.expense_id = e.id
                where e.group_id = p_group and e.currency = p_currency and e.paid_by is not null and s.member_id = p_member
                  and not public.shared_dormant(e.group_id, e.date)), 0)
    + coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and from_member = p_member), 0)
    - coalesce((select sum(amount) from public.shared_settlements
                where group_id = p_group and currency = p_currency and to_member = p_member), 0)
$$;

-- ── Repetidos: 0035, saltando los días congelados ─────────────────────────
-- Una fecha congelada se salta para siempre (next_n avanza sin anotar).
-- Con la cuenta todavía congelada solo se saltan las fechas que ya no
-- pueden dejar de serlo (antes de ayer en el servidor: nadie descongela
-- más atrás); desde ahí se espera, para no perder el día en que se
-- descongele.
create or replace function public.shared_materialize(p_today date default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  today date := least(greatest(coalesce(p_today, current_date), current_date - 1), current_date + 1);
  r record;
  d date;
  n int;
  made int := 0;
  open_from date;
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
    select f.from_date into open_from from public.shared_freezes f where f.group_id = r.group_id and f.to_date is null;
    loop
      d := public.shared_rec_date(r.start_date, r.frequency, n);
      exit when d > today or made >= 500;
      if open_from is not null and d > open_from then
        exit when d >= current_date - 1;
        n := n + 1;
        continue;
      end if;
      if public.shared_dormant(r.group_id, d) then
        n := n + 1;
        continue;
      end if;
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

-- ── Congelar y descongelar: cualquier miembro activo (Root, D1) ──────────
create or replace function public.shared_freeze(p_group text, p_today date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text;
  day date := public.shared_freeze_day(p_today);
begin
  perform public.shared_require_uid();
  me := public.shared_my_member(p_group);
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  perform 1 from public.shared_groups where id = p_group for update;
  if public.shared_frozen(p_group) then raise exception 'shared:frozen' using errcode = '22023'; end if;
  -- Nunca antes de que se descongelara la última vez.
  day := greatest(day, coalesce((select max(to_date) from public.shared_freezes where group_id = p_group), day));
  insert into public.shared_freezes (group_id, from_date, frozen_by) values (p_group, day, me);
  insert into public.shared_notices (group_id, actor, kind) values (p_group, me, 'freeze');
end;
$$;

create or replace function public.shared_thaw(p_group text, p_today date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text;
  f record;
  day date := public.shared_freeze_day(p_today);
begin
  perform public.shared_require_uid();
  me := public.shared_my_member(p_group);
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  perform 1 from public.shared_groups where id = p_group for update;
  select * into f from public.shared_freezes where group_id = p_group and to_date is null;
  if not found then return; end if;
  -- Ni antes de que se congelara, ni antes de lo que materialize ya saltó.
  day := greatest(day, f.from_date, current_date - 1);
  if day = f.from_date then
    -- El mismo día: no hubo días congelados, no queda historial.
    delete from public.shared_freezes where id = f.id;
  else
    update public.shared_freezes set to_date = day, thawed_by = me where id = f.id;
  end if;
  insert into public.shared_notices (group_id, actor, kind) values (p_group, me, 'thaw');
end;
$$;

-- ── Las entradas que escriben: igual por dentro, con la revisión antes ────
alter function public.shared_add_movement(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text, text)
  rename to shared_add_movement_0035;
alter function public.shared_edit_movement(text, text, text, text, bigint, text, text, date, jsonb, text, text)
  rename to shared_edit_movement_0035;
alter function public.shared_delete_expense(text) rename to shared_delete_expense_0039;
alter function public.shared_edit_recurring(text, text, text, text, bigint, text, text, jsonb, text, text)
  rename to shared_edit_recurring_0039;
revoke all on function public.shared_add_movement_0035(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text, text)
  from public, anon, authenticated;
revoke all on function public.shared_edit_movement_0035(text, text, text, text, bigint, text, text, date, jsonb, text, text)
  from public, anon, authenticated;
revoke all on function public.shared_delete_expense_0039(text) from public, anon, authenticated;
revoke all on function public.shared_edit_recurring_0039(text, text, text, text, bigint, text, text, jsonb, text, text)
  from public, anon, authenticated;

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
begin
  perform 1 from public.shared_groups where id = p_group for update;
  if public.shared_frozen(p_group) or public.shared_dormant(p_group, p_date) then
    raise exception 'shared:frozen' using errcode = '22023';
  end if;
  return public.shared_add_movement_0035(
    p_group, p_concept, p_category_key, p_amount, p_paid_by, p_split_mode, p_date, p_splits,
    p_category_name, p_original_currency, p_original_amount, p_fx_rate, p_repeat, p_currency, p_kind);
end;
$$;

create or replace function public.shared_edit_movement(
  p_expense text, p_kind text, p_concept text, p_category_key text, p_amount bigint, p_paid_by text,
  p_split_mode text, p_date date, p_splits jsonb,
  p_category_name text default null,
  p_currency text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  e record;
begin
  select x.group_id, x.date into e from public.shared_expenses x where x.id = p_expense;
  if found then
    perform 1 from public.shared_groups where id = e.group_id for update;
    if public.shared_frozen(e.group_id) or public.shared_dormant(e.group_id, e.date)
       or public.shared_dormant(e.group_id, p_date) then
      raise exception 'shared:frozen' using errcode = '22023';
    end if;
  end if;
  return public.shared_edit_movement_0035(
    p_expense, p_kind, p_concept, p_category_key, p_amount, p_paid_by, p_split_mode, p_date, p_splits,
    p_category_name, p_currency);
end;
$$;

-- Lo dormido sí se puede borrar (quien lo anotó) una vez descongelada.
create or replace function public.shared_delete_expense(p_expense text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g text;
begin
  select x.group_id into g from public.shared_expenses x where x.id = p_expense;
  if g is not null then
    perform 1 from public.shared_groups where id = g for update;
    if public.shared_frozen(g) then raise exception 'shared:frozen' using errcode = '22023'; end if;
  end if;
  perform public.shared_delete_expense_0039(p_expense);
end;
$$;

create or replace function public.shared_edit_recurring(
  p_recurring text, p_kind text, p_concept text, p_category_key text, p_amount bigint, p_paid_by text,
  p_split_mode text, p_splits jsonb,
  p_category_name text default null,
  p_currency text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  g text;
begin
  select x.group_id into g from public.shared_recurring x where x.id = p_recurring;
  if g is not null then
    perform 1 from public.shared_groups where id = g for update;
    if public.shared_frozen(g) then raise exception 'shared:frozen' using errcode = '22023'; end if;
  end if;
  return public.shared_edit_recurring_0039(
    p_recurring, p_kind, p_concept, p_category_key, p_amount, p_paid_by, p_split_mode, p_splits,
    p_category_name, p_currency);
end;
$$;

-- ── Snapshot de 0055: lo dormido aparte, sin repetidos mientras esté
-- congelada y con el historial de congelamientos. Así las versiones viejas
-- de la app tampoco lo cuentan (no conocen 'dormant' ni 'freezes').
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
          from public.shared_expenses e where e.group_id = g.id and not public.shared_dormant(g.id, e.date)
        ),
        'dormant', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', e.id, 'concept', e.concept, 'amount', e.amount, 'currency', e.currency,
            'paid_by', e.paid_by, 'date', e.date, 'kind', e.kind,
            'mine', e.created_by is not null and e.created_by = uid
          ) order by e.date desc, e.created_at desc), '[]'::jsonb)
          from public.shared_expenses e where e.group_id = g.id and public.shared_dormant(g.id, e.date)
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
          from public.shared_recurring r where r.group_id = g.id and r.active and not public.shared_frozen(g.id)
        ),
        'freezes', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', f.id, 'from', f.from_date, 'to', f.to_date, 'frozen_by', f.frozen_by, 'thawed_by', f.thawed_by
          ) order by f.from_date desc), '[]'::jsonb)
          from public.shared_freezes f where f.group_id = g.id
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

-- ── Avisos: send-reminders los reclama (una sola vez) y los manda ─────────
-- Una fila por persona a avisar: los miembros activos con cuenta, menos
-- quien lo hizo. Avisos de más de un día se dan por vencidos.
create or replace function public.shared_notice_targets(p_limit int default 200)
returns table (user_id uuid, kind text, group_name text, actor_name text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with claimed as (
    update public.shared_notices n set sent_at = now()
    where n.id in (
      select x.id from public.shared_notices x
      where x.sent_at is null
      order by x.created_at
      limit greatest(1, least(coalesce(p_limit, 200), 500))
      for update skip locked
    )
    returning n.group_id, n.actor, n.kind, n.created_at
  )
  select m.user_id, c.kind, g.name, coalesce(a.display_name, '')
  from claimed c
  join public.shared_groups g on g.id = c.group_id
  join public.shared_members m on m.group_id = c.group_id and m.status = 'active' and m.user_id is not null
  left join public.shared_members a on a.id = c.actor
  where c.created_at > now() - interval '1 day'
    and m.id is distinct from c.actor;
end;
$$;

revoke all on function public.shared_dormant(text, date) from public, anon, authenticated;
revoke all on function public.shared_frozen(text) from public, anon, authenticated;
revoke all on function public.shared_freeze_day(date) from public, anon, authenticated;
revoke all on function public.shared_pair(text, text, text, text) from public, anon, authenticated;
revoke all on function public.shared_net(text, text, text) from public, anon, authenticated;
revoke all on function public.shared_notice_targets(int) from public, anon, authenticated;
grant execute on function public.shared_notice_targets(int) to service_role;
revoke all on function public.shared_materialize(date) from public, anon;
revoke all on function public.shared_freeze(text, date) from public, anon;
revoke all on function public.shared_thaw(text, date) from public, anon;
revoke all on function public.shared_add_movement(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text, text)
  from public, anon;
revoke all on function public.shared_edit_movement(text, text, text, text, bigint, text, text, date, jsonb, text, text) from public, anon;
revoke all on function public.shared_delete_expense(text) from public, anon;
revoke all on function public.shared_edit_recurring(text, text, text, text, bigint, text, text, jsonb, text, text) from public, anon;
revoke all on function public.shared_snapshot() from public, anon;
grant execute on function public.shared_materialize(date) to authenticated;
grant execute on function public.shared_freeze(text, date) to authenticated;
grant execute on function public.shared_thaw(text, date) to authenticated;
grant execute on function public.shared_add_movement(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text, text)
  to authenticated;
grant execute on function public.shared_edit_movement(text, text, text, text, bigint, text, text, date, jsonb, text, text) to authenticated;
grant execute on function public.shared_delete_expense(text) to authenticated;
grant execute on function public.shared_edit_recurring(text, text, text, text, bigint, text, text, jsonb, text, text) to authenticated;
grant execute on function public.shared_snapshot() to authenticated;
