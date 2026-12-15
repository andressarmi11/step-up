-- Préstamos (docs/PRESTAMOS.md). Re-ejecutable y aditiva: una app vieja no lee
-- esta tabla y sigue funcionando.
--
-- - loans: un préstamo por fila (Me deben / Debo, quién, cuánto, cuándo) en
--   `data`, como trips (0044). Eliminar deja deleted_at; cleanup_expired lo
--   purga a los 180 días. Los abonos NO van aquí: son movimientos con id
--   `loan:<id>:…` en transactions (sin columnas nuevas).
-- - cleanup_expired(): la de 0071 tal cual más la línea de loans.
--
-- Deshacer: drop table public.loans; y volver a crear cleanup_expired de 0071.

create table if not exists public.loans (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.loans drop constraint if exists loans_data_size;
alter table public.loans add constraint loans_data_size check (pg_column_size(data) <= 2000);
alter table public.loans drop constraint if exists loans_id_size;
alter table public.loans add constraint loans_id_size check (char_length(id) <= 64);

alter table public.loans enable row level security;

drop policy if exists loans_select_own on public.loans;
create policy loans_select_own on public.loans
  for select using ((select auth.uid()) = user_id);
drop policy if exists loans_insert_own on public.loans;
create policy loans_insert_own on public.loans
  for insert with check ((select auth.uid()) = user_id);
drop policy if exists loans_update_own on public.loans;
create policy loans_update_own on public.loans
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Mismos permisos que las demás tablas de usuario (0038, 0044).
revoke all on table public.loans from anon;
revoke truncate, trigger, references on table public.loans from authenticated;

create or replace function public.cleanup_expired() returns void
language sql security definer set search_path = public as $$
  delete from public.inbox     where created_at < now() - interval '15 days';
  delete from public.reminders where remind_at  < now() - interval '15 days';
  delete from public.deletions where deleted_at < now() - interval '180 days';
  delete from public.savings_moves   where deleted_at < now() - interval '180 days';
  delete from public.trips           where deleted_at < now() - interval '180 days';
  delete from public.savings_pockets where deleted_at < now() - interval '180 days';
  delete from public.savings_plans   where deleted_at < now() - interval '180 days';
  delete from public.loans           where deleted_at < now() - interval '180 days';
  delete from public.ai_usage               where day < current_date - 40;
  delete from public.ai_usage_global        where day < current_date - 40;
  delete from public.dictation_usage        where day < current_date - 40;
  delete from public.dictation_usage_global where day < current_date - 40;
  delete from public.claude_usage           where day < current_date - 40;
  delete from public.claude_usage_global    where day < current_date - 40;
  delete from public.consents_archive where archived_at < now() - interval '2 years';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  delete from public.shared_notices where created_at < now() - interval '30 days';
$$;
revoke all on function public.cleanup_expired() from public, anon, authenticated;
