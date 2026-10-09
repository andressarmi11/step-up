-- 0027 — Fair reminder batches and a shared account's history kept
-- (2026-10-09). Schema only: no user data is touched.

-- ── 1. Reminders: no single user can take a whole run ─────────────────
-- send-reminders read the 500 oldest due reminders of everyone. One user
-- with thousands of them filled every run and delayed everybody else's.
-- This returns at most p_per_user per user, oldest first, p_limit in all.
create or replace function public.due_reminders(
  p_from timestamptz, p_to timestamptz, p_per_user int, p_limit int
) returns table (id text)
language sql stable security invoker set search_path = '' as $$
  select r.id from (
    select x.id, x.remind_at,
           row_number() over (partition by x.user_id order by x.remind_at) as n
    from public.reminders x
    where x.status = 'scheduled' and x.remind_at > p_from and x.remind_at <= p_to
  ) r
  where r.n <= p_per_user
  order by r.remind_at
  limit p_limit;
$$;
revoke all on function public.due_reminders(timestamptz, timestamptz, int, int) from public, anon, authenticated;
grant execute on function public.due_reminders(timestamptz, timestamptz, int, int) to service_role;

-- ── 2. Shared accounts: an expense with someone who left stays ────────
-- Who left had already paid or been paid (shared_leave refuses otherwise),
-- and the account's history must keep showing it. Deleting the expense
-- would turn that into a debt with someone who no longer sees the account.
create or replace function public.shared_delete_expense(p_expense text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  gid text;
begin
  perform public.shared_require_uid();
  select group_id into gid from public.shared_expenses where id = p_expense;
  if gid is null then return; end if;
  if not public.shared_is_member(gid) then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if exists (
    select 1 from public.shared_members m
    where m.status = 'left' and (
      m.id = (select paid_by from public.shared_expenses where id = p_expense)
      or m.id in (select member_id from public.shared_splits where expense_id = p_expense)
    )
  ) then
    raise exception 'shared:member_left' using errcode = '22023';
  end if;
  delete from public.shared_expenses where id = p_expense;
end;
$$;
