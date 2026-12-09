-- Audit 2026-12-09, SEC-1: row size caps on the two tables migration 0061
-- left out, which the app writes straight through PostgREST. `not valid`: old
-- rows aren't scanned. Pasted by Root in the SQL Editor (it has
-- `alter … constraint`), after a dump; then `migration repair --status applied 0067`.
-- Largest values in prod on 2026-12-08: endpoint 198, p256dh 87, auth 22,
-- user_agent 163, deletions.entity_id 100. Undo: supabase/manual/deshacer-0067.sql.

alter table public.push_subscriptions drop constraint if exists push_subscriptions_size_check;
alter table public.push_subscriptions add constraint push_subscriptions_size_check check (
  char_length(endpoint) <= 1000
  and (p256dh is null or char_length(p256dh) <= 200)
  and (auth is null or char_length(auth) <= 100)
  and (user_agent is null or char_length(user_agent) <= 500)
) not valid;

alter table public.deletions drop constraint if exists deletions_size_check;
alter table public.deletions add constraint deletions_size_check check (
  char_length(entity_id) <= 200
) not valid;
