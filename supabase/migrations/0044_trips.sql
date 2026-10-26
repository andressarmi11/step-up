-- Viajes (docs/VIAJES.md). Re-ejecutable y aditiva: una app vieja no envía
-- estas columnas ni lee esta tabla, y sigue funcionando.
--
-- - trips: un viaje por fila (nombre, fechas, presupuesto, de dónde sale la
--   plata) en `data`, como los bolsillos. Eliminar deja deleted_at.
-- - transactions.trip_id: el viaje de un gasto; nulo = ninguno.
-- - transactions.funded_amount: la parte del gasto que pagó un bolsillo
--   (transactions.pocket_id; nulo = Sin asignar). Esa parte baja Mis ahorros
--   y no el saldo disponible. La app lo calcula; nulo = nada.

alter table public.transactions add column if not exists trip_id text;
alter table public.transactions add column if not exists funded_amount bigint;

create table if not exists public.trips (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.trips drop constraint if exists trips_data_size;
alter table public.trips add constraint trips_data_size check (pg_column_size(data) <= 4000);

alter table public.trips enable row level security;

drop policy if exists trips_select_own on public.trips;
create policy trips_select_own on public.trips
  for select using ((select auth.uid()) = user_id);
drop policy if exists trips_insert_own on public.trips;
create policy trips_insert_own on public.trips
  for insert with check ((select auth.uid()) = user_id);
drop policy if exists trips_update_own on public.trips;
create policy trips_update_own on public.trips
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Mismos permisos que las demás tablas de usuario (0038).
revoke all on table public.trips from anon;
revoke truncate, trigger, references on table public.trips from authenticated;
