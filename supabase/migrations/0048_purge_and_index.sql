-- Auditoría total 2026-10-26, pendientes (D-9, D-11). Re-ejecutable.
-- Lleva `delete`: se pega en el SQL Editor (el conector no la deja pasar).
--
-- D-9: lo borrado con deleted_at (viajes, bolsillos, sus movimientos y
-- planes de ahorro) ya no se guarda para siempre: se purga a los 180 días,
-- el mismo plazo que las marcas de borrado (Ley 1581, minimización).
-- D-11: transactions_user_id_id_key repetía el índice de la llave primaria.
-- El FK de reminders se apoyaba en él: se rehace sobre la llave primaria.

create or replace function public.cleanup_expired() returns void
language sql security definer set search_path = public as $$
  delete from public.inbox     where created_at < now() - interval '15 days';
  delete from public.reminders where remind_at  < now() - interval '15 days';
  delete from public.deletions where deleted_at < now() - interval '180 days';
  delete from public.savings_moves   where deleted_at < now() - interval '180 days';
  delete from public.trips           where deleted_at < now() - interval '180 days';
  delete from public.savings_pockets where deleted_at < now() - interval '180 days';
  delete from public.savings_plans   where deleted_at < now() - interval '180 days';
$$;
revoke all on function public.cleanup_expired() from public, anon, authenticated;

alter table public.reminders drop constraint if exists reminders_transaction_owner_fkey;
alter table public.transactions drop constraint if exists transactions_user_id_id_key;
alter table public.reminders add constraint reminders_transaction_owner_fkey
  foreign key (user_id, transaction_id) references public.transactions (user_id, id) on delete cascade;
