-- 0059 · Eliminar la cuenta siempre, baja por correo y prueba del consentimiento
-- (auditoría 2026-11-15, LEG-1, LEG-2, LEG-4; decisiones D1 (a) y D7 (a) de Root).
--
-- · LEG-1: delete_account ya no se niega por saldos en compartidas (Ley 1581,
--   derecho de supresión). El miembro queda 'left', sin correo, y su saldo
--   queda congelado y visible para los demás, que lo pueden saldar. Sus
--   repetidos se detienen o se reparten entre los que quedan.
-- · LEG-2: admin_delete_account(uid) hace lo mismo para una baja pedida por
--   correo. Sin grant: solo desde el SQL Editor (docs/OPERACION.md).
-- · LEG-4: antes de borrar, las aceptaciones se copian a consents_archive
--   sin user_id (hash del correo, versión, fecha, adulto, plataforma). Se
--   guardan 2 años (la purga está en 0060) como prueba de la autorización.
-- Solo create / create or replace.

create table if not exists public.consents_archive (
  id uuid primary key default gen_random_uuid(),
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  version text not null check (length(version) between 1 and 20),
  adult boolean not null,
  platform text not null check (platform in ('web', 'android', 'ios')),
  app_version text check (length(app_version) <= 20),
  accepted_at timestamptz not null,
  archived_at timestamptz not null default now()
);
create index if not exists consents_archive_hash on public.consents_archive (email_hash);
create index if not exists consents_archive_archived on public.consents_archive (archived_at);
alter table public.consents_archive enable row level security;
-- Sin políticas: nadie la lee ni la escribe desde la app.
revoke all on public.consents_archive from anon, authenticated;

create or replace function public.admin_delete_account(p_uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mail text;
  r record;
begin
  if p_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select lower(email) into mail from auth.users where id = p_uid;
  -- Sale de cada cuenta compartida aunque haya saldo: queda congelado.
  for r in select group_id, id from public.shared_members where user_id = p_uid and status <> 'left' loop
    perform public.shared_drop_member(r.group_id, r.id, false);
  end loop;
  update public.shared_members set email = null, status = 'left', updated_at = now() where user_id = p_uid;
  if coalesce(mail, '') <> '' then
    insert into public.consents_archive (email_hash, version, adult, platform, app_version, accepted_at)
    select encode(sha256(convert_to(mail, 'UTF8')), 'hex'), c.version, c.adult, c.platform, c.app_version, c.accepted_at
    from public.consents c where c.user_id = p_uid;
  end if;
  delete from auth.users where id = p_uid;
end;
$$;
revoke all on function public.admin_delete_account(uuid) from public, anon, authenticated;

-- Reemplaza la de 0040: ya no lanza 'shared:unsettled'.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  perform public.admin_delete_account(auth.uid());
end;
$$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
