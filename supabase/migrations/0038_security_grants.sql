-- Auditoría de seguridad 2026-10-25 (docs/consejo/audits/2026-10-25/seguridad.md).
-- Re-ejecutable y solo quita permisos: RLS ya protegía cada fila, esto es
-- defensa en profundidad para que un fallo futuro de una política no deje
-- nada abierto.
--
-- - anon (sin sesión) no lee ni escribe ninguna tabla de usuario: RLS le
--   devolvía cero filas, ahora ni siquiera tiene el permiso. fx_rates sigue
--   legible (la app la lee antes de iniciar sesión).
-- - TRUNCATE salta RLS: nadie fuera del servidor lo necesita. TRIGGER y
--   REFERENCES tampoco.

do $$
declare
  t text;
begin
  foreach t in array array[
    'budgets', 'categories', 'deletions', 'inbox', 'ingest_tokens', 'payment_methods',
    'push_subscriptions', 'recurring_rules', 'reminders', 'savings_moves', 'savings_plans',
    'savings_pockets', 'settings', 'transactions'
  ] loop
    execute format('revoke all on table public.%I from anon', t);
    execute format('revoke truncate, trigger, references on table public.%I from authenticated', t);
  end loop;
  foreach t in array array[
    'fx_rates', 'shared_expenses', 'shared_groups', 'shared_members', 'shared_recurring',
    'shared_settlements', 'shared_splits'
  ] loop
    execute format('revoke truncate, trigger, references on table public.%I from anon, authenticated', t);
  end loop;
end $$;

revoke execute on function public.shared_scale(text) from anon;
revoke execute on function public.touch_synced_at() from anon;
