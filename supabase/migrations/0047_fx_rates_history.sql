-- Auditoría total 2026-10-26, pendientes (B7 / D-5): la tasa de cada día.
-- Re-ejecutable y aditiva.
--
-- public.fx_rates guarda solo la tabla de hoy, así que un gasto en otra
-- moneda con fecha pasada se convertía a la tasa de hoy. Desde ahora cada
-- tabla del día queda también en public.fx_rates_history (un trigger la
-- copia cuando fx-rates escribe), y la app usa la del día del movimiento.
-- Los días de antes de esta migración no tienen tabla: siguen con la de hoy.

create table if not exists public.fx_rates_history (
  base text not null check (base ~ '^[A-Z]{3}$'),
  day date not null,
  rates jsonb not null check (jsonb_typeof(rates) = 'object'),
  primary key (base, day)
);

alter table public.fx_rates_history enable row level security;

drop policy if exists fx_rates_history_read on public.fx_rates_history;
create policy fx_rates_history_read on public.fx_rates_history for select to anon, authenticated using (true);

revoke all on public.fx_rates_history from anon, authenticated;
grant select on public.fx_rates_history to anon, authenticated;

create or replace function public.fx_rates_keep_day() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.fx_rates_history (base, day, rates)
  values (new.base, new.fetched_on, new.rates)
  on conflict (base, day) do update set rates = excluded.rates;
  return new;
end;
$$;

revoke all on function public.fx_rates_keep_day() from public, anon, authenticated;

drop trigger if exists fx_rates_keep_day on public.fx_rates;
create trigger fx_rates_keep_day after insert or update on public.fx_rates
  for each row execute function public.fx_rates_keep_day();

-- La tabla de hoy, para no esperar a la próxima corrida del cron.
insert into public.fx_rates_history (base, day, rates)
select base, fetched_on, rates from public.fx_rates
on conflict (base, day) do nothing;
