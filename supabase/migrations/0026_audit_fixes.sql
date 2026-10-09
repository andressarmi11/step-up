-- 0026 — Audit fixes (2026-10-09). Schema and permissions only: no user
-- data is touched.

-- ── 1. A row id is unique per user, not across every user ─────────────
-- Shared-account rows have predictable ids (shared:<expense>:<member>), and
-- with a primary key on `id` alone another member could insert a row of
-- their own with that id first: the owner's upsert then hit their row,
-- RLS refused it, and the owner's whole sync batch failed on every retry.
-- Upserts resolve on the primary key, and every row the app writes carries
-- user_id, so the client doesn't change. The reminders FK already points
-- at (user_id, id).
alter table public.transactions drop constraint transactions_pkey;
alter table public.transactions add primary key (user_id, id);
alter table public.reminders drop constraint reminders_pkey;
alter table public.reminders add primary key (user_id, id);

-- ── 2. Shared accounts: one settle or leave at a time per account ─────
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
  -- One payment at a time per account: two at once (a double tap, or both
  -- members paying together) each saw the same balance and both went in.
  perform 1 from public.shared_groups where id = p_group for update;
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
    select 1 from public.shared_members x
    where x.group_id = p_group and x.id <> me and public.shared_pair(p_group, me, x.id) <> 0
  ) then
    raise exception 'shared:unsettled' using errcode = '22023';
  end if;
  update public.shared_members set status = 'left', updated_at = now() where id = me;
end;
$$;

-- ── 3. Shared tables: writes only through the functions ───────────────
-- RLS already has no write policy for them; this makes it explicit.
revoke insert, update, delete, truncate on public.shared_groups, public.shared_members,
  public.shared_expenses, public.shared_splits, public.shared_settlements,
  public.shared_recurring from authenticated;

-- ── 4. Linter warnings ────────────────────────────────────────────────
alter function public.touch_synced_at() set search_path = '';
-- Supabase's own "enable RLS on new tables" event-trigger function: it
-- only makes sense as a trigger, never as an RPC.
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
