-- 0058 · Control del enlace y de quién está en una cuenta compartida
-- (auditoría 2026-11-15, SEC-1; decisión D2 (a) de Root).
--
-- Antes, el enlace /u/<código> no cambiaba nunca, nadie podía sacar a otro
-- miembro y quien salía volvía a entrar con el mismo enlace. Un enlace
-- filtrado (o un exmiembro) veía para siempre las cuentas de pago del grupo.
-- Ahora:
--   · shared_regenerate_code: cualquier miembro activo cambia el enlace; el
--     viejo deja de servir.
--   · shared_remove_member: cualquier miembro activo saca a otro, con la
--     misma regla de paz y salvo que salir (shared:unsettled).
--   · shared_join ya no reactiva a quien salió o fue sacado: para volver,
--     alguien lo invita de nuevo (shared_invite lo deja en 'pending').
-- El cuerpo de shared_leave (0039) pasa a shared_drop_member, que sirve
-- para salir, sacar a otro y, sin la regla (0059), eliminar la cuenta.
-- Solo create or replace: se aplica por el conector.

-- ── Sacar a un miembro de la cuenta (interna, sin grant) ───────────────
-- p_check: exigir paz y salvo. Lo que pagaba deja de anotarse y de los
-- repetidos de los demás sale del reparto (igual que en 0039).
create or replace function public.shared_drop_member(p_group text, p_member text, p_check boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text := p_member;
  simplified boolean;
  one_cur text;
  r record;
  rest jsonb;
  n int;
  base bigint;
  extra bigint;
  mine bigint;
  mine_pct numeric;
begin
  if me is null or not exists (select 1 from public.shared_members where id = me and group_id = p_group and status <> 'left') then
    return;
  end if;
  select simplify_debts, settle_currency into simplified, one_cur from public.shared_groups where id = p_group for update;
  if not p_check then
    null;
  elsif simplified and one_cur is not null then
    if abs(public.shared_net_in(p_group, me)) > public.shared_currency_count(p_group)
       or exists (
         select 1 from (
           select currency from public.shared_expenses where group_id = p_group
           union
           select currency from public.shared_settlements where group_id = p_group
         ) c
         where c.currency <> one_cur
           and not ((select settle_rates from public.shared_groups where id = p_group) ? c.currency)
           and public.shared_net(p_group, me, c.currency) <> 0
       ) then
      raise exception 'shared:unsettled' using errcode = '22023';
    end if;
  elsif simplified then
    if exists (
      select 1 from (
        select currency from public.shared_expenses where group_id = p_group
        union
        select currency from public.shared_settlements where group_id = p_group
      ) c
      where public.shared_net(p_group, me, c.currency) <> 0
    ) then
      raise exception 'shared:unsettled' using errcode = '22023';
    end if;
  elsif exists (
    select 1
    from public.shared_members x
    cross join (
      select currency from public.shared_expenses where group_id = p_group
      union
      select currency from public.shared_settlements where group_id = p_group
    ) c
    where x.group_id = p_group and x.id <> me and public.shared_pair(p_group, me, x.id, c.currency) <> 0
  ) then
    raise exception 'shared:unsettled' using errcode = '22023';
  end if;

  -- Una invitación sin aceptar también se va con su correo.
  update public.shared_members set status = 'left', email = null, updated_at = now() where id = me;

  update public.shared_recurring set active = false, updated_at = now()
  where group_id = p_group and active and paid_by = me;

  for r in
    select * from public.shared_recurring
    where group_id = p_group and active and paid_by is not null
      and exists (select 1 from jsonb_array_elements(splits) s where s ->> 'member_id' = me)
    for update
  loop
    rest := coalesce((select jsonb_agg(s order by o) from jsonb_array_elements(r.splits) with ordinality x(s, o)
                      where s ->> 'member_id' <> me), '[]'::jsonb);
    n := jsonb_array_length(rest);
    if r.split_mode = 'equal' and n > 0 then
      base := r.amount / n;
      extra := r.amount - base * n;
      rest := (
        select jsonb_agg(jsonb_build_object('member_id', id, 'amount', base + case when k <= extra then 1 else 0 end) order by o)
        from (
          select s ->> 'member_id' as id, o,
                 row_number() over (order by (s ->> 'member_id') = r.paid_by desc, o) as k
          from jsonb_array_elements(rest) with ordinality x(s, o)
        ) q
      );
    else
      select coalesce((s ->> 'amount')::bigint, 0), coalesce((s ->> 'pct')::numeric, 0) into mine, mine_pct
      from jsonb_array_elements(r.splits) s where s ->> 'member_id' = me limit 1;
      if exists (select 1 from jsonb_array_elements(rest) s where s ->> 'member_id' = r.paid_by) then
        rest := (
          select jsonb_agg(case when s ->> 'member_id' = r.paid_by
                   then s || jsonb_build_object('amount', (s ->> 'amount')::bigint + mine)
                        || case when r.split_mode = 'pct' then jsonb_build_object('pct', coalesce((s ->> 'pct')::numeric, 0) + mine_pct) else '{}'::jsonb end
                   else s end order by o)
          from jsonb_array_elements(rest) with ordinality x(s, o)
        );
      else
        rest := rest || jsonb_build_array(jsonb_build_object('member_id', r.paid_by, 'amount', mine)
          || case when r.split_mode = 'pct' then jsonb_build_object('pct', mine_pct) else '{}'::jsonb end);
      end if;
    end if;
    if public.shared_splits_ok(p_group, r.amount, r.split_mode, rest) then
      update public.shared_recurring set splits = rest, updated_at = now() where id = r.id;
    else
      update public.shared_recurring set active = false, updated_at = now() where id = r.id;
    end if;
  end loop;
end;
$$;
revoke all on function public.shared_drop_member(text, text, boolean) from public, anon, authenticated;

-- ── Salir (reemplaza la de 0039, mismo comportamiento) ─────────────────
create or replace function public.shared_leave(p_group text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.shared_require_uid();
  perform public.shared_drop_member(p_group, public.shared_my_member(p_group), true);
end;
$$;
revoke all on function public.shared_leave(text) from public, anon;
grant execute on function public.shared_leave(text) to authenticated;

-- ── Sacar a otro miembro ───────────────────────────────────────────────
create or replace function public.shared_remove_member(p_group text, p_member text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text;
begin
  perform public.shared_require_uid();
  me := public.shared_my_member(p_group);
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  if p_member is null or p_member = me
     or not exists (select 1 from public.shared_members where id = p_member and group_id = p_group and status <> 'left') then
    raise exception 'shared:bad_member' using errcode = '22023';
  end if;
  perform public.shared_drop_member(p_group, p_member, true);
end;
$$;
revoke all on function public.shared_remove_member(text, text) from public, anon;
grant execute on function public.shared_remove_member(text, text) to authenticated;

-- ── Cambiar el enlace ──────────────────────────────────────────────────
create or replace function public.shared_regenerate_code(p_group text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  code text;
begin
  perform public.shared_require_uid();
  if public.shared_my_member(p_group) is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  code := public.shared_new_code();
  update public.shared_groups set invite_code = code where id = p_group;
  return code;
end;
$$;
revoke all on function public.shared_regenerate_code(text) from public, anon;
grant execute on function public.shared_regenerate_code(text) to authenticated;

-- ── Unirse con el enlace (reemplaza la de 0022) ────────────────────────
-- Quien salió o fue sacado ya no vuelve solo con el enlace: necesita que
-- alguien lo invite (su fila queda 'pending' y entra aceptando o con el
-- enlace).
create or replace function public.shared_join(p_code text, p_display_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
  gid text;
  m public.shared_members;
  dn text := public.shared_clean_name(p_display_name, split_part(mail, '@', 1));
begin
  select id into gid from public.shared_groups where invite_code = upper(btrim(coalesce(p_code, '')));
  if gid is null then raise exception 'shared:bad_code' using errcode = 'P0002'; end if;

  select * into m from public.shared_members where group_id = gid and user_id = uid;
  if m.id is not null then
    if m.status = 'left' then raise exception 'shared:removed' using errcode = '42501'; end if;
    update public.shared_members set status = 'active', email = null, display_name = dn, updated_at = now() where id = m.id;
    return gid;
  end if;
  -- An invitation to my e-mail (maybe already in some splits): claim it.
  update public.shared_members set user_id = uid, email = null, status = 'active', display_name = dn, updated_at = now()
  where id = (
    select id from public.shared_members
    where group_id = gid and user_id is null and status = 'pending' and mail <> '' and lower(email) = mail
    order by created_at limit 1
  );
  if found then return gid; end if;
  if (select count(*) from public.shared_members where group_id = gid) >= 50 then
    raise exception 'shared:too_many' using errcode = '22023';
  end if;
  insert into public.shared_members (group_id, user_id, display_name, status) values (gid, uid, dn, 'active');
  return gid;
end;
$$;
revoke all on function public.shared_join(text, text) from public, anon;
grant execute on function public.shared_join(text, text) to authenticated;

-- ── Invitar de nuevo (reemplaza la de 0022) ────────────────────────────
-- Como el enlace ya no devuelve a quien salió, cualquier miembro activo
-- puede invitarlo otra vez desde Miembros aunque no compartan otra cuenta:
-- su fila pasa a 'pending' y entra aceptando o con el enlace.
create or replace function public.shared_invite(p_group text, p_contact uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  me text := public.shared_my_member(p_group);
  existing text;
  cname text;
  mid text;
begin
  if me is null then raise exception 'shared:not_member' using errcode = '42501'; end if;
  select id into existing from public.shared_members where group_id = p_group and user_id = p_contact;
  if existing is not null then
    update public.shared_members set status = case when status = 'active' then status else 'pending' end,
      invited_by = me, updated_at = now()
    where id = existing;
    return existing;
  end if;
  if (select count(*) from public.shared_members where group_id = p_group) >= 50 then
    raise exception 'shared:too_many' using errcode = '22023';
  end if;

  select b.display_name into cname
  from public.shared_members a join public.shared_members b on b.group_id = a.group_id
  where a.user_id = uid and a.status = 'active' and b.user_id = p_contact and b.status = 'active'
  order by b.updated_at desc limit 1;
  if cname is null then raise exception 'shared:not_contact' using errcode = '42501'; end if;
  insert into public.shared_members (group_id, user_id, display_name, invited_by)
  values (p_group, p_contact, cname, me) returning id into mid;
  return mid;
end;
$$;
revoke all on function public.shared_invite(text, uuid) from public, anon;
grant execute on function public.shared_invite(text, uuid) to authenticated;
