-- Bolsillos de ahorro (docs/BOLSILLOS.md). Re-ejecutable y aditiva: una app
-- vieja no envía estas columnas ni lee estas tablas, y sigue funcionando.
--
-- - savings_pockets: un bolsillo por fila (nombre, meta, color de la paleta)
--   en `data`. Eliminar deja la fila con deleted_at: su saldo vuelve solo a
--   "Sin asignar" y la eliminación viaja como cualquier cambio.
-- - savings_moves: "Mover" entre bolsillos (nulo = Sin asignar). No es dinero
--   que entra o sale: no cambia Mis ahorros ni el saldo disponible.
-- - transactions.pocket_id / recurring_rules.pocket_id: el bolsillo de una
--   fila de Ahorro; nulo = Sin asignar (todo lo anterior queda ahí).
-- El saldo de cada bolsillo no se guarda: lo calcula la app.

alter table public.transactions add column if not exists pocket_id text;
alter table public.recurring_rules add column if not exists pocket_id text;

create table if not exists public.savings_pockets (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.savings_moves (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.savings_pockets drop constraint if exists savings_pockets_data_size;
alter table public.savings_pockets add constraint savings_pockets_data_size check (pg_column_size(data) <= 4000);
alter table public.savings_moves drop constraint if exists savings_moves_data_size;
alter table public.savings_moves add constraint savings_moves_data_size check (pg_column_size(data) <= 4000);

alter table public.savings_pockets enable row level security;
alter table public.savings_moves enable row level security;

drop policy if exists savings_pockets_select_own on public.savings_pockets;
create policy savings_pockets_select_own on public.savings_pockets
  for select using ((select auth.uid()) = user_id);
drop policy if exists savings_pockets_insert_own on public.savings_pockets;
create policy savings_pockets_insert_own on public.savings_pockets
  for insert with check ((select auth.uid()) = user_id);
drop policy if exists savings_pockets_update_own on public.savings_pockets;
create policy savings_pockets_update_own on public.savings_pockets
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists savings_moves_select_own on public.savings_moves;
create policy savings_moves_select_own on public.savings_moves
  for select using ((select auth.uid()) = user_id);
drop policy if exists savings_moves_insert_own on public.savings_moves;
create policy savings_moves_insert_own on public.savings_moves
  for insert with check ((select auth.uid()) = user_id);
drop policy if exists savings_moves_update_own on public.savings_moves;
create policy savings_moves_update_own on public.savings_moves
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
