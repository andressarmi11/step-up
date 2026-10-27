-- Auditoría total 2026-10-26 (D-7, D-8). Re-ejecutable, aditiva.
--
-- D-7: consents solo se lee y se inserta desde la app, como el resto de
-- tablas desde 0038. Y un consent_version vacío ya no hace fallar el
-- registro entero: sin versión no se escribe la fila (ConsentGate la pide
-- al entrar).
-- D-8: integridad mínima para lo nuevo de 0043 y 0044.

revoke all on public.consents from authenticated;
grant select, insert on public.consents to authenticated;

create or replace function public.consent_from_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if length(coalesce(m->>'consent_version', '')) between 1 and 20 and m->>'consent_adult' = 'true' then
    insert into public.consents (user_id, version, adult, platform, app_version)
    values (
      new.id,
      m->>'consent_version',
      true,
      case when m->>'consent_platform' in ('web', 'android', 'ios') then m->>'consent_platform' else 'web' end,
      left(m->>'consent_app_version', 20)
    );
  end if;
  return new;
end;
$$;

revoke all on function public.consent_from_signup() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'transactions_funded_amount_nonneg') then
    alter table public.transactions add constraint transactions_funded_amount_nonneg
      check (funded_amount is null or funded_amount >= 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'settings_extra_currencies_max') then
    alter table public.settings add constraint settings_extra_currencies_max
      check (extra_currencies is null or cardinality(extra_currencies) <= 60) not valid;
  end if;
end $$;
