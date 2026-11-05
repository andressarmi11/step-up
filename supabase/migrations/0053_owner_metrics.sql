-- Métricas agregadas sin rastreo (auditoría 1.3.0, propuesta 8 / P-4).
--
-- Una vista solo para el dueño, en un esquema que la API no expone: la app no
-- puede leerla (ni anon ni authenticated tienen permiso). Root la consulta en
-- el SQL Editor de Supabase:  select * from owner_stats.metrics;
-- Cuenta desde tablas que ya existen. Ningún dato nuevo, nada por persona.

create schema if not exists owner_stats;
revoke all on schema owner_stats from public, anon, authenticated;

create or replace view owner_stats.metrics as
with month_bal as (
  -- El mes calendario pasado, por persona: entradas menos salidas reales
  -- (sin lo prestado/devuelto en compartidas ni lo que sale de ahorros).
  select user_id,
         sum(case when type = 'income' then amount else -amount end) as net
  from public.transactions
  where status <> 'cancelled'
    and coalesce(savings_out, false) = false
    and coalesce(shared_kind, '') not in ('lent', 'reimbursement')
    and coalesce(cycle_payment_date, date) >= date_trunc('month', now() - interval '1 month')::date
    and coalesce(cycle_payment_date, date) < date_trunc('month', now())::date
  group by user_id
)
select
  (select count(*) from auth.users) as personas,
  (select count(distinct user_id) from public.transactions where updated_at > now() - interval '7 days') as activas_7_dias,
  (select count(distinct user_id) from public.transactions where updated_at > now() - interval '30 days') as activas_30_dias,
  (select count(distinct user_id) from public.inbox where created_at > now() - interval '15 days') as con_buzon_15_dias,
  (select count(distinct user_id) from public.ingest_tokens) as con_atajo,
  (select count(*) from month_bal) as con_movimientos_mes_pasado,
  (select count(*) from month_bal where net > 0) as mes_pasado_en_positivo,
  (select coalesce(sum(count), 0) from public.ai_usage where day > current_date - 7) as preguntas_ia_7_dias,
  (select coalesce(sum(count), 0) from public.dictation_usage where day > current_date - 7) as dictados_7_dias;

revoke all on owner_stats.metrics from public, anon, authenticated;
