-- Sync de settings por campo (auditoría 2026-11-15, BE-3, 1.30.0): cuándo
-- cambió por última vez cada campo que un dispositivo edita por su cuenta
-- (reconcileMark, payAccounts, ignoredMerchants). La app combina por campo
-- en vez de que gane la fila entera más reciente. Aditiva y re-ejecutable:
-- una app sin actualizar no envía la columna y sigue igual.
alter table public.settings add column if not exists fields_updated_at jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'settings_fields_updated_at_check') then
    alter table public.settings add constraint settings_fields_updated_at_check
      check (fields_updated_at is null or (jsonb_typeof(fields_updated_at) = 'object' and pg_column_size(fields_updated_at) < 500));
  end if;
end $$;
