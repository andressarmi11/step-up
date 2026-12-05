-- Pruebas de quién recibe los avisos diarios (0063 y 0065; auditoría
-- 2026-12-05, QA-2 y BE-2). Igual que shared.test.sql: `npx supabase test db`
-- o `scripts/pgtap/run.sh`. Todo se deshace al final.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

-- f = fresca (anotó hace 3 días), i = inactiva (nada en 20 días),
-- n = nueva (terminó la bienvenida ayer, sin nada), h = anotó hoy,
-- o = apagó el aviso, p = sin dispositivo con avisos.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000001' || l || '0')::uuid, l || '@example.com'
from unnest(array['1','2','3','4','5','6']) l;
create temp table who (letter text primary key, id uuid);
insert into who select x.letter, ('00000000-0000-0000-0000-0000000001' || x.n || '0')::uuid
from (values ('f','1'),('i','2'),('n','3'),('h','4'),('o','5'),('p','6')) x(letter, n);

insert into public.settings (user_id, onboarded_at, daily_nudge)
select id, case letter when 'n' then now() - interval '1 day' else now() - interval '60 days' end,
       case letter when 'o' then false else null end
from who
on conflict (user_id) do update set onboarded_at = excluded.onboarded_at, daily_nudge = excluded.daily_nudge;

insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
select id, 'https://push.example/' || letter, 'k', 'a' from who where letter <> 'p';

insert into public.transactions (id, user_id, type, concept, amount, date, status, created_at)
select 'tx-' || letter, id, 'expense', 'Almuerzo', 25000, current_date, 'paid',
       case letter when 'f' then now() - interval '3 days' when 'i' then now() - interval '20 days'
                   when 'p' then now() - interval '3 days' when 'o' then now() - interval '3 days'
                   else now() end
from who where letter in ('f','i','h','o','p');

create temp table nudged as
select user_id from public.daily_nudge_targets(date_trunc('day', now()), 2000);

select ok(exists (select 1 from nudged where user_id = (select id from who where letter = 'f')), 'Quien anotó hace 3 días y nada hoy recibe el aviso');
select ok(not exists (select 1 from nudged where user_id = (select id from who where letter = 'i')), 'Con 20 días sin anotar nada, el aviso se calla (BE-2)');
select ok(exists (select 1 from nudged where user_id = (select id from who where letter = 'n')), 'Quien terminó la bienvenida ayer lo recibe aunque no haya anotado nada');
select ok(not exists (select 1 from nudged where user_id = (select id from who where letter = 'h')), 'Quien ya anotó hoy no lo recibe');
select ok(not exists (select 1 from nudged where user_id = (select id from who where letter = 'o')), 'Quien lo apagó no lo recibe');
select ok(not exists (select 1 from nudged where user_id = (select id from who where letter = 'p')), 'Sin dispositivo con avisos no se cuenta');

-- Resumen del Buzón: pendientes y al menos uno de los últimos 3 días.
insert into public.inbox (user_id, texto, status, created_at) values
  ((select id from who where letter = 'f'), 'Compra por $25.000', 'pending', now() - interval '1 day'),
  ((select id from who where letter = 'i'), 'Compra por $9.000', 'pending', now() - interval '10 days');
select is((select pending from public.inbox_digest_targets(3, 2000) where user_id = (select id from who where letter = 'f')), 1, 'El resumen del Buzón cuenta lo pendiente reciente');
select ok(not exists (select 1 from public.inbox_digest_targets(3, 2000) where user_id = (select id from who where letter = 'i')), 'Lo pendiente viejo no vuelve a sonar');

select * from finish();
rollback;
