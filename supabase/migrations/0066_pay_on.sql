-- Mover un movimiento (1.39.0, Root 2026-12-08). Re-ejecutable y solo aditiva.
--
-- transactions.pay_on: el día en que sale la plata cuando la persona lo
-- movió ("Mover a…") o pagó la tarjeta antes. null = no se movió: manda
-- cycle_payment_date (tarjeta) o date. No cambia la compra ni el extracto.

alter table public.transactions add column if not exists pay_on date;
