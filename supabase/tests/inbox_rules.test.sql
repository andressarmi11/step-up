-- Reglas del Buzón (0072): cada quien ve y cambia solo las suyas, tope de
-- 100, "N veces" atómico, y el resumen de las 10 a. m. no cuenta lo que se
-- anota solo. `npx supabase test db` o `scripts/pgtap/run.sh`. Todo se deshace.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'beto@example.com');

create function pg_temp.as_user(p_n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a' || p_n, true),
         set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000a' || p_n, 'role', 'authenticated')::text, true);
$$;

select pg_temp.as_user('1');
set local role authenticated;
insert into public.inbox_rules (merchant, category_id, payment_method_id, auto) values ('rappi', 'cat-dom', 'm-visa', true);
select is((select user_id from public.inbox_rules where merchant = 'rappi'), '00000000-0000-0000-0000-0000000000a1'::uuid, 'La regla queda a nombre de quien la crea');
select throws_ok($$ insert into public.inbox_rules (user_id, merchant) values ('00000000-0000-0000-0000-0000000000a2', 'uber') $$,
  '42501', null, 'Nadie crea reglas a nombre de otro');
select throws_ok($$ insert into public.inbox_rules (merchant) values ('ab') $$, '23514', null, 'El comercio tiene 3 letras o más');
select public.inbox_rule_hit((select id from public.inbox_rules where merchant = 'rappi'), 2);
select is((select hits from public.inbox_rules where merchant = 'rappi'), 2, 'inbox_rule_hit suma las veces');

select pg_temp.as_user('2');
select is((select count(*)::int from public.inbox_rules), 0, 'Beto no ve las reglas de Ana');
update public.inbox_rules set auto = false where merchant = 'rappi';
select public.inbox_rule_hit((select id from public.inbox_rules where merchant = 'rappi' limit 1), 5);
reset role;
select ok((select auto from public.inbox_rules where merchant = 'rappi'), 'Beto no cambia las reglas de Ana');
select is((select hits from public.inbox_rules where merchant = 'rappi'), 2, 'Beto no le suma veces a una regla ajena');

-- Tope de 100 por persona.
insert into public.inbox_rules (user_id, merchant)
select '00000000-0000-0000-0000-0000000000a2', 'comercio ' || n from generate_series(1, 100) n;
select throws_ok($$ insert into public.inbox_rules (user_id, merchant) values ('00000000-0000-0000-0000-0000000000a2', 'uno mas') $$,
  '23514', null, 'Máximo 100 reglas por persona');

-- Resumen de las 10 a. m.: lo marcado por una regla se anota solo al abrir.
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000a1', 'https://push.example/a', 'k', 'a');
insert into public.inbox (user_id, texto, status, rule_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'Compraste $32.900 en RAPPI', 'pending', (select id from public.inbox_rules where merchant = 'rappi')),
  ('00000000-0000-0000-0000-0000000000a1', 'Compraste $9.000 en UBER', 'pending', null);
select is((select pending from public.inbox_digest_targets(3, 2000) where user_id = '00000000-0000-0000-0000-0000000000a1'), 1,
  'El resumen no cuenta lo que una regla anota sola');

-- Borrar la regla suelta la marca: la entrada vuelve a esperar a la persona.
delete from public.inbox_rules where merchant = 'rappi';
select is((select count(*)::int from public.inbox where user_id = '00000000-0000-0000-0000-0000000000a1' and rule_id is not null), 0,
  'Sin la regla, la entrada queda sin marca');

select * from finish();
rollback;
