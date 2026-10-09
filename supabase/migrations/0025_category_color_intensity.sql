-- How strongly a category's colour is painted, chosen under its colours in
-- the category editor: -2 (soft) … 2 (strong), 0 = as the palette is.
-- Idempotent: existing rows get 0, so nothing changes until someone moves it.
alter table public.categories
  add column if not exists color_intensity smallint not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'categories_color_intensity_range'
  ) then
    alter table public.categories
      add constraint categories_color_intensity_range check (color_intensity between -2 and 2);
  end if;
end
$$;
