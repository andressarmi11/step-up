-- Pruebas del SQL real de Compartidas y de eliminar la cuenta (auditoría
-- 2026-11-15, T-04/T-05). Con Docker: `npx supabase test db`. Sin Docker:
-- `scripts/pgtap/run.sh` (Postgres + pgTAP locales). Ver docs/TESTING.md.
-- Todo corre dentro de una transacción y se deshace al final.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

-- Personas de prueba y "entrar como" (lo que auth.uid() y auth.jwt() leen).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'beto@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'caro@example.com'),
  ('00000000-0000-0000-0000-00000000000d', 'dani@example.com'),
  ('00000000-0000-0000-0000-00000000000e', 'eva@example.com');

create function pg_temp.as_user(p_letter text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000' || p_letter, true),
         set_config('request.jwt.claims', json_build_object(
           'sub', '00000000-0000-0000-0000-00000000000' || p_letter,
           'email', (select email from auth.users where id = ('00000000-0000-0000-0000-00000000000' || p_letter)::uuid),
           'role', 'authenticated')::text, true);
$$;
create function pg_temp.member(p_group text, p_letter text) returns text language sql as $$
  select id from public.shared_members
  where group_id = p_group and user_id = ('00000000-0000-0000-0000-00000000000' || p_letter)::uuid
$$;
create temp table ctx (k text primary key, v text);
grant all on ctx to public;

-- ── Crear la cuenta y entrar con el enlace ─────────────────────────────
select pg_temp.as_user('a');
insert into ctx values ('g', public.shared_create_group('Casa', 'hogar', 'COP', 'Ana'));
insert into ctx values ('code', (select invite_code from public.shared_groups where id = (select v from ctx where k = 'g')));
select pg_temp.as_user('b');
select is(public.shared_join((select v from ctx where k = 'code'), 'Beto'), (select v from ctx where k = 'g'), 'Beto entra con el enlace');
select pg_temp.as_user('c');
select is(public.shared_join((select v from ctx where k = 'code'), 'Caro'), (select v from ctx where k = 'g'), 'Caro entra con el enlace');
select is((select count(*)::int from public.shared_members where group_id = (select v from ctx where k = 'g') and status = 'active'), 3, 'Tres miembros activos');

-- ── Gasto 40/30/30 ─────────────────────────────────────────────────────
select pg_temp.as_user('a');
select isnt(public.shared_add_movement(
  (select v from ctx where k = 'g'), 'Mercado', 'mercado', 100000,
  pg_temp.member((select v from ctx where k = 'g'), 'a'), 'exact', current_date,
  jsonb_build_array(
    jsonb_build_object('member_id', pg_temp.member((select v from ctx where k = 'g'), 'a'), 'amount', 40000),
    jsonb_build_object('member_id', pg_temp.member((select v from ctx where k = 'g'), 'b'), 'amount', 30000),
    jsonb_build_object('member_id', pg_temp.member((select v from ctx where k = 'g'), 'c'), 'amount', 30000))
), null, 'Gasto 40/30/30 anotado');
select is(public.shared_pair((select v from ctx where k = 'g'), pg_temp.member((select v from ctx where k = 'g'), 'a'),
  pg_temp.member((select v from ctx where k = 'g'), 'b'), 'COP'), 30000::bigint, 'Beto le debe 30.000 a Ana');

-- ── Salir: con saldo no, saldado sí ────────────────────────────────────
select pg_temp.as_user('b');
select throws_like($$ select public.shared_leave((select v from ctx where k = 'g')) $$, '%shared:unsettled%', 'Beto no sale con saldo');
select isnt(public.shared_settle((select v from ctx where k = 'g'), pg_temp.member((select v from ctx where k = 'g'), 'b'),
  pg_temp.member((select v from ctx where k = 'g'), 'a'), 30000, 'transfer', current_date), null, 'Beto le paga a Ana');
select lives_ok($$ select public.shared_leave((select v from ctx where k = 'g')) $$, 'Saldado, Beto sale');
select is((select status from public.shared_members where id = pg_temp.member((select v from ctx where k = 'g'), 'b')), 'left', 'Beto queda como left');

-- ── SEC-1: quien salió no vuelve solo con el enlace ────────────────────
select throws_like($$ select public.shared_join((select v from ctx where k = 'code'), 'Beto') $$, '%shared:removed%', 'Beto no vuelve con el enlace viejo');
-- Pero sí si alguien lo invita de nuevo.
select pg_temp.as_user('a');
select lives_ok($$ select public.shared_invite((select v from ctx where k = 'g'), '00000000-0000-0000-0000-00000000000b') $$, 'Ana invita a Beto otra vez');
select pg_temp.as_user('b');
select is(public.shared_join((select v from ctx where k = 'code'), 'Beto'), (select v from ctx where k = 'g'), 'Invitado, Beto vuelve');

-- ── SEC-1: cambiar el enlace ───────────────────────────────────────────
select pg_temp.as_user('d');
select throws_like($$ select public.shared_regenerate_code((select v from ctx where k = 'g')) $$, '%shared:not_member%', 'Quien no es miembro no cambia el enlace');
select pg_temp.as_user('a');
insert into ctx values ('code2', public.shared_regenerate_code((select v from ctx where k = 'g')));
select isnt((select v from ctx where k = 'code2'), (select v from ctx where k = 'code'), 'El enlace nuevo es otro');
select pg_temp.as_user('d');
select throws_like($$ select public.shared_join((select v from ctx where k = 'code'), 'Dani') $$, '%shared:bad_code%', 'El enlace viejo ya no sirve');
select is(public.shared_join((select v from ctx where k = 'code2'), 'Dani'), (select v from ctx where k = 'g'), 'El enlace nuevo sí');

-- ── SEC-1: sacar a un miembro (misma regla de paz y salvo) ─────────────
select pg_temp.as_user('a');
select throws_like($$ select public.shared_remove_member((select v from ctx where k = 'g'), pg_temp.member((select v from ctx where k = 'g'), 'c')) $$,
  '%shared:unsettled%', 'No se saca a Caro mientras debe');
select throws_like($$ select public.shared_remove_member((select v from ctx where k = 'g'), pg_temp.member((select v from ctx where k = 'g'), 'a')) $$,
  '%shared:bad_member%', 'Para sacarse a uno mismo está Salir');
select lives_ok($$ select public.shared_remove_member((select v from ctx where k = 'g'), pg_temp.member((select v from ctx where k = 'g'), 'd')) $$,
  'Ana saca a Dani, que no debe nada');
select pg_temp.as_user('d');
select throws_like($$ select public.shared_join((select v from ctx where k = 'code2'), 'Dani') $$, '%shared:removed%', 'Dani, sacada, no vuelve con el enlace');
select throws_like($$ select public.shared_remove_member((select v from ctx where k = 'g'), pg_temp.member((select v from ctx where k = 'g'), 'a')) $$,
  '%shared:not_member%', 'Dani ya no puede sacar a nadie');

-- ── LEG-1 (D1): eliminar la cuenta con saldo ───────────────────────────
-- Caro debe 30.000. Se borra igual; su saldo queda congelado y visible.
insert into public.consents (user_id, version, adult, platform) values ('00000000-0000-0000-0000-00000000000c', '2026-11-04.2', true, 'web');
insert into ctx values ('caro', pg_temp.member((select v from ctx where k = 'g'), 'c'));
select pg_temp.as_user('c');
select lives_ok($$ select public.delete_account() $$, 'Caro elimina su cuenta aunque debe');
select is((select count(*)::int from auth.users where email = 'caro@example.com'), 0, 'El usuario de Caro ya no existe');
select is((select status || '|' || coalesce(email, '-') || '|' || coalesce(user_id::text, '-') from public.shared_members where id = (select v from ctx where k = 'caro')),
  'left|-|-', 'Caro queda left, sin correo ni usuario');
select is(public.shared_pair((select v from ctx where k = 'g'), pg_temp.member((select v from ctx where k = 'g'), 'a'), (select v from ctx where k = 'caro'), 'COP'),
  30000::bigint, 'Su deuda sigue visible para Ana');
select pg_temp.as_user('a');
select isnt(public.shared_settle((select v from ctx where k = 'g'), (select v from ctx where k = 'caro'),
  pg_temp.member((select v from ctx where k = 'g'), 'a'), 30000, 'cash', current_date), null, 'Ana puede saldarla');

-- ── LEG-4 (D7): la prueba del consentimiento queda sin user_id ─────────
select is((select count(*)::int from public.consents_archive where email_hash = encode(sha256(convert_to('caro@example.com', 'UTF8')), 'hex')),
  1, 'Su aceptación queda en consents_archive con el hash del correo');

-- ── materialize con fecha futura: el servidor la limita a hoy ±1 día ───
select pg_temp.as_user('a');
select isnt(public.shared_add_movement(
  (select v from ctx where k = 'g'), 'Arriendo', 'hogar', 2000, pg_temp.member((select v from ctx where k = 'g'), 'a'), 'equal', current_date + 20,
  jsonb_build_array(
    jsonb_build_object('member_id', pg_temp.member((select v from ctx where k = 'g'), 'a'), 'amount', 1000),
    jsonb_build_object('member_id', pg_temp.member((select v from ctx where k = 'g'), 'b'), 'amount', 1000)),
  p_repeat => 'monthly'), null, 'Repetido mensual que empieza en 20 días');
select is(public.shared_materialize(current_date + 365), 0, 'Pedir un año adelante no anota nada antes de tiempo');

-- ── LEG-2 y SEC-2: permisos y candados ─────────────────────────────────
select ok(not has_function_privilege('authenticated', 'public.admin_delete_account(uuid)', 'execute'), 'admin_delete_account no es para la app');
select ok(not has_function_privilege('authenticated', 'public.shared_drop_member(text, text, boolean)', 'execute'), 'shared_drop_member no es para la app');
select ok((select bool_and(prosrc like '%pg_advisory_xact_lock%') from pg_proc
  where proname in ('ai_take_quota', 'claude_take_quota', 'dictation_take_quota')), 'Los tres cupos toman un candado antes de contar');

-- ── BE-6: la API vieja ya no está a la mano de la app ─────────────────
select is((select count(*)::int from pg_proc where proname = 'shared_add_expense'), 0, 'shared_add_expense ya no existe');
select is((select count(*)::int from pg_proc where proname = 'shared_put_expense'), 1, 'Solo queda shared_put_expense con p_kind');
select ok(not has_function_privilege('authenticated', 'public.shared_edit_expense(text, text, text, bigint, text, text, date, jsonb, text, text)', 'execute'),
  'shared_edit_expense solo se usa por dentro de shared_edit_movement');
select pg_temp.as_user('a');
-- Llega a las reglas de shared_edit_expense (Beto ya salió), no a "permission denied".
select throws_like($$ select public.shared_edit_movement(
  (select id from public.shared_expenses where concept = 'Mercado' limit 1), 'expense', 'Mercado y frutas', 'mercado', 50000,
  null, 'exact', current_date, '[]'::jsonb, null, null) $$, '%shared:member_left%', 'Editar sigue pasando por shared_edit_expense sin el permiso directo');

select * from finish();
rollback;
