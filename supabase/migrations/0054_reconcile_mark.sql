-- Cuadre con el banco (1.26.0): el último cuadre se guarda en la nube para que
-- todos los dispositivos partan del mismo saldo (antes vivía en cada
-- teléfono y dos dispositivos creaban ajustes dobles). Aditiva y
-- re-ejecutable: una app sin actualizar no envía la columna y sigue igual.
-- Gana la fila de settings más reciente (updated_at), como el resto.
alter table public.settings add column if not exists reconcile_mark jsonb;
alter table public.settings drop constraint if exists settings_reconcile_mark_check;
alter table public.settings add constraint settings_reconcile_mark_check
  check (reconcile_mark is null or (jsonb_typeof(reconcile_mark) = 'object' and pg_column_size(reconcile_mark) < 1000));
