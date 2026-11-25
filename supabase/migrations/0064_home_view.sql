-- Vistas de Inicio (1.36.0, Root 2026-11-24). Re-ejecutable y solo aditiva.
--
-- settings.home_view: cómo muestra Inicio los movimientos, elegido en la
-- bienvenida o en Ajustes › Inicio. null = 'summary' (el Inicio de siempre).

alter table public.settings add column if not exists home_view text;

do $$ begin
  alter table public.settings add constraint settings_home_view_check
    check (home_view is null or home_view in ('summary', 'list', 'calendar'));
exception when duplicate_object then null;
end $$;
