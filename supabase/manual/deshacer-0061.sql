-- Deshace 0061_row_size_checks.sql (topes de tamaño por fila).
-- Solo quita las restricciones `check`; no toca datos. Pegar en el SQL Editor
-- si 0061 bloquea a alguien, y luego:
--   npx supabase migration repair --status reverted 0061
alter table public.transactions drop constraint if exists transactions_size_check;
alter table public.categories drop constraint if exists categories_size_check;
alter table public.payment_methods drop constraint if exists payment_methods_size_check;
alter table public.recurring_rules drop constraint if exists recurring_rules_size_check;
alter table public.budgets drop constraint if exists budgets_size_check;
alter table public.settings drop constraint if exists settings_size_check;
