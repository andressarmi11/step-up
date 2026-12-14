-- Congelar una cuenta compartida (0069). Con Docker: `npx supabase test db`.
-- Sin Docker: `scripts/pgtap/run.sh`. Todo se deshace al final.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'fer@example.com'),
  ('00000000-0000-0000-0000-0000000000f2', 'gabo@example.com'),
  ('00000000-0000-0000-0000-0000000000f3', 'hugo@example.com');

create function pg_temp.as_user(p_n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f' || p_n, true),
         set_config('request.jwt.claims', json_build_object(
           'sub', '00000000-0000-0000-0000-0000000000f' || p_n,
           'email', (select email from auth.users where id = ('00000000-0000-0000-0000-0000000000f' || p_n)::uuid),
           'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text);
grant all on ctx to public;
create function pg_temp.g() returns text language sql as $$ select v from ctx where k = 'g' $$;
create function pg_temp.m(p_n text) returns text language sql as $$
  select id from public.shared_members
  where group_id = pg_temp.g() and user_id = ('00000000-0000-0000-0000-0000000000f' || p_n)::uuid
$$;
-- Un gasto de 10.000 que pagó Fer, mitad y mitad con Gabo, el día dado.
create function pg_temp.add(p_date date, p_repeat text default 'none') returns text language sql as $$
  select public.shared_add_movement(pg_temp.g(), 'Arriendo', 'hogar', 10000, pg_temp.m('1'), 'exact', p_date,
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.m('1'), 'amount', 5000),
                      jsonb_build_object('member_id', pg_temp.m('2'), 'amount', 5000)),
    null, null, null, null, p_repeat)
$$;
create function pg_temp.owes() returns bigint language sql as $$
  select public.shared_pair(pg_temp.g(), pg_temp.m('1'), pg_temp.m('2'), 'COP')
$$;

select pg_temp.as_user('1');
insert into ctx values ('g', public.shared_create_group('Hogar', 'hogar', 'COP', 'Fer'));
insert into ctx values ('code', (select invite_code from public.shared_groups where id = pg_temp.g()));
select pg_temp.as_user('2');
select is(public.shared_join((select v from ctx where k = 'code'), 'Gabo'), pg_temp.g(), 'Gabo entra');

-- ── Antes de congelar: hoy y un gasto con fecha futura ────────────────
select pg_temp.as_user('1');
select isnt(pg_temp.add(current_date), null, 'Gasto de hoy');
select isnt(pg_temp.add(current_date + 5), null, 'Gasto con fecha en 5 días');
select is(pg_temp.owes(), 10000::bigint, 'Gabo debe 10.000');

-- ── Congelar ──────────────────────────────────────────────────────────
select pg_temp.as_user('3');
select throws_like($$ select public.shared_freeze(pg_temp.g(), current_date) $$, '%shared:not_member%', 'Quien no es miembro no congela');
select pg_temp.as_user('2');
select lives_ok($$ select public.shared_freeze(pg_temp.g(), current_date) $$, 'Cualquier miembro congela (Gabo)');
select throws_like($$ select public.shared_freeze(pg_temp.g(), current_date) $$, '%shared:frozen%', 'No se congela dos veces');
select is(pg_temp.owes(), 5000::bigint, 'El de hoy cuenta; el de dentro de 5 días queda dormido');

select pg_temp.as_user('1');
select throws_like($$ select pg_temp.add(current_date) $$, '%shared:frozen%', 'Congelada no se agrega nada');
select throws_like($$ select public.shared_delete_expense((select id from public.shared_expenses where group_id = pg_temp.g() limit 1)) $$,
  '%shared:frozen%', 'Congelada no se borra nada');
select isnt(public.shared_settle(pg_temp.g(), pg_temp.m('2'), pg_temp.m('1'), 5000, 'transfer', current_date), null,
  'Congelada sí se salda lo de antes (Gabo paga)');
select is(pg_temp.owes(), 0::bigint, 'A paz y salvo con lo de antes');

-- El snapshot: lo dormido aparte, el congelamiento abierto.
select is(jsonb_array_length((select g -> 'dormant' from jsonb_array_elements(public.shared_snapshot() -> 'groups') g)), 1,
  'El snapshot manda lo dormido aparte');
select is(jsonb_array_length((select g -> 'expenses' from jsonb_array_elements(public.shared_snapshot() -> 'groups') g)), 1,
  'Y en expenses solo lo que cuenta');
select ok((select (g -> 'freezes' -> 0 ->> 'to') is null from jsonb_array_elements(public.shared_snapshot() -> 'groups') g),
  'El congelamiento sigue abierto');

-- Aviso a Fer (no a Gabo, que congeló).
select is((select array_agg(user_id::text) from public.shared_notice_targets(50)),
  array['00000000-0000-0000-0000-0000000000f1'], 'El aviso le llega a Fer, no a quien congeló');
select is((select count(*)::int from public.shared_notice_targets(50)), 0, 'Cada aviso se manda una sola vez');

-- ── Descongelar el mismo día: no queda nada ───────────────────────────
select lives_ok($$ select public.shared_thaw(pg_temp.g(), current_date) $$, 'Fer descongela');
select is((select count(*)::int from public.shared_freezes where group_id = pg_temp.g()), 0, 'El mismo día no deja historial');
select is(pg_temp.owes(), 5000::bigint, 'El gasto de dentro de 5 días vuelve a contar (Gabo debe su parte)');

-- ── Repetido mensual con un periodo congelado en el medio ────────────
-- Empieza hace dos meses; congelada de 5 días después del inicio a 3 días
-- antes de hoy: la del mes pasado se salta para siempre.
delete from public.shared_expenses where group_id = pg_temp.g();
delete from public.shared_settlements where group_id = pg_temp.g();
select isnt(pg_temp.add((current_date - interval '2 months')::date, 'monthly'), null, 'Repetido mensual desde hace dos meses');
insert into public.shared_freezes (group_id, from_date, to_date)
  values (pg_temp.g(), (current_date - interval '2 months')::date + 5, current_date - 3);
select public.shared_materialize(current_date);
select is((select array_agg(date order by date) from public.shared_expenses where group_id = pg_temp.g()),
  array[(current_date - interval '2 months')::date, current_date], 'Se salta la del mes congelado, sigue la de hoy');

-- Congelada desde ayer y sin descongelar: la de hoy no se anota ni se salta.
delete from public.shared_expenses where group_id = pg_temp.g() and date = current_date;
update public.shared_recurring set next_n = 2 where group_id = pg_temp.g();
insert into public.shared_freezes (group_id, from_date) values (pg_temp.g(), current_date - 1);
select public.shared_materialize(current_date);
select is((select next_n from public.shared_recurring where group_id = pg_temp.g()), 2,
  'Con la cuenta congelada, la de hoy espera (no se pierde si se descongela hoy)');
select is(jsonb_array_length((select g -> 'recurring' from jsonb_array_elements(public.shared_snapshot() -> 'groups') g)), 0,
  'Congelada, el snapshot no manda repetidos (las versiones viejas no los proyectan)');

-- 0070 (audit 2026-12-11, SEC-1): only the server touches these tables; no
-- grants for anon or authenticated, TRUNCATE included.
select is((select count(*)::int from information_schema.role_table_grants
  where table_schema = 'public' and table_name in ('shared_freezes', 'shared_notices')
    and grantee in ('anon', 'authenticated')), 0, 'Sin permisos de tabla para anon ni authenticated (0070)');

-- 0071 (audit 2026-12-14, PRIV-1): the daily purge drops freeze notices
-- older than 30 days and keeps the recent ones.
insert into public.shared_notices (group_id, kind, created_at, sent_at)
  values (pg_temp.g(), 'freeze', now() - interval '31 days', now() - interval '31 days');
select public.cleanup_expired();
select is((select count(*)::int from public.shared_notices where group_id = pg_temp.g() and created_at < now() - interval '30 days'), 0,
  'La purga borra los avisos de congelar de más de 30 días (0071)');
select ok((select count(*) from public.shared_notices where group_id = pg_temp.g() and created_at > now() - interval '30 days') > 0,
  'Y deja los recientes');

select * from finish();
rollback;
