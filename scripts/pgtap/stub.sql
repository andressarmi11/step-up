-- Lo mínimo de Supabase para correr las migraciones en un Postgres desechable
-- (sin Docker). `supabase test db` no lo necesita: ya trae todo esto.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create schema if not exists extensions;
create schema if not exists cron;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create table if not exists cron.job_run_details (runid bigserial primary key, end_time timestamptz);
create table if not exists cron.job (jobid bigserial primary key, jobname text);
create or replace function cron.schedule(a text, b text, c text) returns bigint language sql as 'select 1::bigint';
create or replace function cron.unschedule(a bigint) returns boolean language sql as 'select true';
create or replace function cron.unschedule(a text) returns boolean language sql as 'select true';
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.role() returns text language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
create or replace function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth, extensions to anon, authenticated, service_role;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pgtap;
create schema if not exists net;
create schema if not exists vault;
create or replace function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as 'select 1::bigint';
create table if not exists vault.decrypted_secrets (name text, decrypted_secret text);
