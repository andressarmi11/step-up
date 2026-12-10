-- Saldo a favor escrito a mano (Root, 2026-12-10). Re-ejecutable y solo aditiva.
--
-- transactions.carry_manual: true cuando la persona escribió el monto de su
-- "Saldo a favor" (id carry:<periodo>). La app ya no lo recalcula. null o
-- false = lo calcula la app (domain/period/carry.ts).

alter table public.transactions add column if not exists carry_manual boolean;
