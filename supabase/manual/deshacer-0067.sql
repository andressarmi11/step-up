-- Undo 0067 (audit 2026-12-09, SEC-1).
alter table public.push_subscriptions drop constraint if exists push_subscriptions_size_check;
alter table public.deletions drop constraint if exists deletions_size_check;
