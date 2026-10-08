-- Re-running 0010 (a `supabase db push` with an incomplete migration
-- history replays it) brings back the old 'send-reminders-every-15-min'
-- job next to the 'send-reminders-every-10-min' that 0015 left, and then
-- every reminder is sent twice. Keep only the 10-minute one.
-- Idempotent; does nothing without pg_cron or without the 10-minute job.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'send-reminders-every-10-min') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'send-reminders-every-15-min';
  end if;
end
$$;
