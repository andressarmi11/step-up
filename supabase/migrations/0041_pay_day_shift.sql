-- 1.4.0: a pay day that falls on a weekend or a Colombian holiday moves to
-- the business day before or after it. Additive: older app versions don't
-- send the column, and an upsert without it leaves it as it is.
alter table public.settings
  add column if not exists pay_day_shift text not null default 'same'
  check (pay_day_shift in ('same', 'before', 'after'));
