-- Compartidas con centavos (1.28.0). Re-ejecutable.
--
-- Los montos de las cuentas compartidas en dólares, euros y similares van
-- en centavos (src/domain/shared/money.ts): 20 USD entre tres son 6,67,
-- 6,67 y 6,66. Las tablas compartidas no cambian (bigint en la unidad más
-- pequeña). Lo que sí cambia es el movimiento propio de cada miembro: su
-- "(equivale a 6,67 USD)" necesita decimales en original_amount.
alter table public.transactions alter column original_amount type numeric(20, 2);
