-- Monedas agregadas y red de la tarjeta (MONEDAS-Y-METODOS.md, 1.8.0).
-- Aditiva y re-ejecutable: los métodos que ya existen quedan con network null.

-- Las monedas que la persona agrega desde el buscador de países.
alter table public.settings add column if not exists extra_currencies text[];

-- Visa, Mastercard o American Express; solo débito y crédito.
alter table public.payment_methods add column if not exists network text;
alter table public.payment_methods drop constraint if exists payment_methods_network_check;
alter table public.payment_methods add constraint payment_methods_network_check
  check (network is null or (network in ('visa','mc','amex') and type in ('debit','credit')));
