-- Prueba de la autorización (plan legal 2026-10-26, Decreto 1377 de 2013).
-- Re-ejecutable.
--
-- Una fila por aceptación: qué versión de los términos y la política de
-- privacidad aceptó cada cuenta, cuándo, y que confirmó tener 18 años o
-- más. Solo se insertan: nadie las edita. Se van con la cuenta (cascade,
-- como el resto de tablas, ver 0021).
--
-- Al registrarse no hay sesión todavía (confirmación por correo), así que
-- la app manda los mismos datos como user metadata y el trigger escribe la
-- fila. Las cuentas que ya existían aceptan en ConsentGate (insert propio).

create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null check (length(version) between 1 and 20),
  adult boolean not null check (adult),
  platform text not null default 'web' check (platform in ('web', 'android', 'ios')),
  app_version text check (length(app_version) <= 20),
  accepted_at timestamptz not null default now()
);

create index if not exists consents_user_version on public.consents (user_id, version);

alter table public.consents enable row level security;

drop policy if exists consents_select_own on public.consents;
create policy consents_select_own on public.consents
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists consents_insert_own on public.consents;
create policy consents_insert_own on public.consents
  for insert to authenticated with check (user_id = (select auth.uid()));

revoke all on public.consents from anon;
revoke update, truncate on public.consents from authenticated;
grant select, insert on public.consents to authenticated;

create or replace function public.consent_from_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if m ? 'consent_version' and m->>'consent_adult' = 'true' then
    insert into public.consents (user_id, version, adult, platform, app_version)
    values (
      new.id,
      left(m->>'consent_version', 20),
      true,
      case when m->>'consent_platform' in ('web', 'android', 'ios') then m->>'consent_platform' else 'web' end,
      left(m->>'consent_app_version', 20)
    );
  end if;
  return new;
end;
$$;

revoke all on function public.consent_from_signup() from public, anon, authenticated;

drop trigger if exists consent_from_signup on auth.users;
create trigger consent_from_signup after insert on auth.users
  for each row execute function public.consent_from_signup();
