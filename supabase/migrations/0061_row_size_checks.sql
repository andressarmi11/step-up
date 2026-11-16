-- 0061 · Tope de tamaño por fila (auditoría 2026-11-15, SEC-3).
--
-- Con RLS cualquiera puede hacer upsert directo por PostgREST: unas cientos
-- de filas de varios MB llenaban los 500 MB del plan Free y dejaban la base
-- en solo lectura para todos. La app ya recorta antes de subir (1.31.0,
-- mappers.ts: concepto 200, notas 2000, nombres 80).
--
-- `not valid`: no revisa las filas viejas (en prod la más larga tiene 83
-- caracteres), solo lo nuevo. Lleva `alter … constraint`: Root la pega en
-- el SQL Editor al menos 7 días después de que 1.31.0 esté en prod, para
-- que ningún teléfono con una versión vieja falle al sincronizar (23514).
-- Re-ejecutable.

alter table public.transactions drop constraint if exists transactions_size_check;
alter table public.transactions add constraint transactions_size_check check (
  char_length(concept) <= 200
  and (notes is null or char_length(notes) <= 2000)
  and (source_label is null or char_length(source_label) <= 80)
  and (reminder is null or pg_column_size(reminder) <= 2000)
) not valid;

alter table public.categories drop constraint if exists categories_size_check;
alter table public.categories add constraint categories_size_check check (char_length(name) <= 80) not valid;

alter table public.payment_methods drop constraint if exists payment_methods_size_check;
alter table public.payment_methods add constraint payment_methods_size_check check (char_length(name) <= 80) not valid;

alter table public.recurring_rules drop constraint if exists recurring_rules_size_check;
alter table public.recurring_rules add constraint recurring_rules_size_check check (char_length(name) <= 200) not valid;

alter table public.budgets drop constraint if exists budgets_size_check;
alter table public.budgets add constraint budgets_size_check check (goal_name is null or char_length(goal_name) <= 80) not valid;

alter table public.settings drop constraint if exists settings_size_check;
alter table public.settings add constraint settings_size_check check (
  (display_name is null or char_length(display_name) <= 80)
  and (pay_accounts is null or pg_column_size(pay_accounts) <= 8000)
  and (ignored_merchants is null or pg_column_size(ignored_merchants) <= 65536)
) not valid;
