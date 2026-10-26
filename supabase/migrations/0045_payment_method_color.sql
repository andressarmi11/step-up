-- Color de la tarjeta en Métodos de pago (1.10.0).
-- Aditiva y re-ejecutable: los métodos que ya existen quedan con color null (el de su tipo).
alter table public.payment_methods add column if not exists color text;
alter table public.payment_methods drop constraint if exists payment_methods_color_check;
alter table public.payment_methods add constraint payment_methods_color_check
  check (color is null or color in ('indigo','graphite','wine','green','blue','black','gold'));
