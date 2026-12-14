-- Auditoría 2026-12-14 · Mesa C · PRIV-1 (antes LEG-2 del 2026-12-11).
-- Root la aprobó (D6). Lleva `delete`: se pega a mano en el SQL Editor tras un
-- dump (docs/OPERACION.md §1) y luego `migration repair --status applied 0071`.
-- La purga diaria (cron cleanup-expired) también borra los avisos de congelar o
-- descongelar de más de 30 días; antes nunca se borraban. Es la función de 0060
-- tal cual más la última línea. Re-ejecutable.
--
-- Deshacer: volver a crear la función de 0060 (sin la línea de shared_notices).

create or replace function public.cleanup_expired() returns void
language sql security definer set search_path = public as $$
  delete from public.inbox     where created_at < now() - interval '15 days';
  delete from public.reminders where remind_at  < now() - interval '15 days';
  delete from public.deletions where deleted_at < now() - interval '180 days';
  delete from public.savings_moves   where deleted_at < now() - interval '180 days';
  delete from public.trips           where deleted_at < now() - interval '180 days';
  delete from public.savings_pockets where deleted_at < now() - interval '180 days';
  delete from public.savings_plans   where deleted_at < now() - interval '180 days';
  delete from public.ai_usage               where day < current_date - 40;
  delete from public.ai_usage_global        where day < current_date - 40;
  delete from public.dictation_usage        where day < current_date - 40;
  delete from public.dictation_usage_global where day < current_date - 40;
  delete from public.claude_usage           where day < current_date - 40;
  delete from public.claude_usage_global    where day < current_date - 40;
  delete from public.consents_archive where archived_at < now() - interval '2 years';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  delete from public.shared_notices where created_at < now() - interval '30 days';
$$;
revoke all on function public.cleanup_expired() from public, anon, authenticated;
