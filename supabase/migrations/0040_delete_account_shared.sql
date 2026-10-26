-- Eliminar la cuenta con cuentas compartidas (auditoría 2026-10-26, D-8).
-- Re-ejecutable. Reemplaza la de 0021.
--
-- Antes, borrar la cuenta dejaba al miembro en cada cuenta compartida con
-- user_id en null (on delete set null): sus deudas quedaban sin nadie que
-- las saldara y su correo seguía guardado, y quien se registrara después con
-- ese correo heredaba el lugar. Ahora es la misma regla que salir
-- (shared_leave, 0033): si no estás a paz y salvo en alguna cuenta, falla con
-- 'shared:unsettled' y no se borra nada. Si lo estás, sales de cada cuenta,
-- tu correo se borra de ellas y luego se borra el usuario.

create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  g text;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  -- shared_leave lanza 'shared:unsettled' con deudas: se revierte todo.
  for g in select group_id from public.shared_members where user_id = uid and status = 'active' loop
    perform public.shared_leave(g);
  end loop;
  update public.shared_members set email = null, status = 'left', updated_at = now() where user_id = uid;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
