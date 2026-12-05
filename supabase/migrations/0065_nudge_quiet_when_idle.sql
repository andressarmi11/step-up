-- "¿Anotaste lo de hoy?" se calla con quien dejó la app (auditoría
-- 2026-12-05, BE-2; Root eligió 14 días). Re-ejecutable y solo aditiva:
-- misma firma que en 0063, así que `create or replace` basta.
--
-- Se manda a quien no anotó nada hoy, SI en los últimos 14 días anotó algo
-- (o le llegó algo al Buzón) o terminó la bienvenida hace menos de 14 días.
-- Con 14 días sin nada, deja de sonar; vuelve sola en cuanto anote algo.

create or replace function public.daily_nudge_targets(p_since timestamptz, p_limit int default 2000)
returns table (user_id uuid)
language sql stable security definer set search_path = public as $$
  select s.user_id
  from public.settings s
  where coalesce(s.daily_nudge, true)
    and s.onboarded_at is not null
    and exists (select 1 from public.push_subscriptions p where p.user_id = s.user_id)
    and not exists (select 1 from public.transactions t where t.user_id = s.user_id and t.created_at >= p_since)
    and not exists (select 1 from public.inbox i where i.user_id = s.user_id and i.created_at >= p_since)
    and (
      s.onboarded_at >= p_since - interval '14 days'
      or exists (select 1 from public.transactions t where t.user_id = s.user_id and t.created_at >= p_since - interval '14 days')
      or exists (select 1 from public.inbox i where i.user_id = s.user_id and i.created_at >= p_since - interval '14 days')
    )
  limit least(greatest(p_limit, 1), 5000);
$$;

revoke all on function public.daily_nudge_targets(timestamptz, int) from public, anon, authenticated;
grant execute on function public.daily_nudge_targets(timestamptz, int) to service_role;
