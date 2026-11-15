-- 0056 · Audit 2026-11-15, BE-1 (P0) + BE-7 + SEC-6.
-- The composite FKs (user_id, X) "on delete set null" nulled user_id too, which
-- is NOT NULL: deleting a card (or category) with synced movements made every
-- later push from that phone fail. Postgres 15+ can null only the column.
-- Has drop/alter constraint: Root pastes it in the SQL Editor after a db dump,
-- then `npx supabase migration repair --status applied 0049 ... 0056`.
begin;

alter table public.transactions drop constraint if exists transactions_payment_method_fkey;
alter table public.transactions add constraint transactions_payment_method_fkey
  foreign key (user_id, payment_method_id) references public.payment_methods (user_id, id)
  on delete set null (payment_method_id);

alter table public.transactions drop constraint if exists transactions_category_fkey;
alter table public.transactions add constraint transactions_category_fkey
  foreign key (user_id, category_id) references public.categories (user_id, id)
  on delete set null (category_id);

alter table public.recurring_rules drop constraint if exists recurring_rules_payment_method_fkey;
alter table public.recurring_rules add constraint recurring_rules_payment_method_fkey
  foreign key (user_id, payment_method_id) references public.payment_methods (user_id, id)
  on delete set null (payment_method_id);

alter table public.recurring_rules drop constraint if exists recurring_rules_category_fkey;
alter table public.recurring_rules add constraint recurring_rules_category_fkey
  foreign key (user_id, category_id) references public.categories (user_id, id)
  on delete set null (category_id);

-- The FK side needs its own index (a card or category delete scans it).
create index if not exists transactions_user_category_idx on public.transactions (user_id, category_id);
create index if not exists transactions_user_payment_method_idx on public.transactions (user_id, payment_method_id);

-- The primary key (user_id, id) already covers these.
drop index if exists public.payment_methods_user_idx;
drop index if exists public.transactions_user_id_idx;

-- ingest's per-minute cap counts every status now (SEC-6). Already created in
-- prod by the connector on 2026-11-15; idempotent here.
create index if not exists inbox_user_created_idx on public.inbox (user_id, created_at);

commit;
