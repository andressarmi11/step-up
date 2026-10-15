-- Índigo (docs/rediseno/REFACTOR-INDIGO.md): Mis ahorros. Re-ejecutable y
-- aditiva: una app vieja no envía estas columnas y sigue funcionando.
--
-- - transactions.savings_out: "Sacar" de tu ahorro. Una fila de Ahorro que
--   solo baja Mis ahorros; nunca vuelve a "Te queda" ni cuenta en Análisis.
--   "Apartar" sigue siendo un gasto normal en la categoría Ahorro.
-- - settings.savings_opening: lo que ya tenías ahorrado antes de usar Ahorro.
--   Mis ahorros = savings_opening + apartado − sacado.

alter table public.transactions
  add column if not exists savings_out boolean not null default false;

alter table public.settings
  add column if not exists savings_opening bigint;

alter table public.settings drop constraint if exists settings_savings_opening_check;
alter table public.settings add constraint settings_savings_opening_check
  check (savings_opening is null or savings_opening between 0 and 1000000000000000);

-- Por revisar (Índigo §2.1): comercios descartados, para no volver a preguntar.
alter table public.settings
  add column if not exists ignored_merchants text[];
alter table public.settings drop constraint if exists settings_ignored_merchants_check;
alter table public.settings add constraint settings_ignored_merchants_check
  check (ignored_merchants is null or cardinality(ignored_merchants) <= 500);
