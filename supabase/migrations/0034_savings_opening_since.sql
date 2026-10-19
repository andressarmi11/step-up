-- Mis ahorros (1.0.0): "lo que ya tenías ahorrado" queda con la fecha en que
-- se anotó y cuenta desde ese mes, nunca en los de antes. Aditiva: una app
-- sin actualizar no la manda y el valor sigue contando como antes.
alter table public.settings add column if not exists savings_opening_since date;
