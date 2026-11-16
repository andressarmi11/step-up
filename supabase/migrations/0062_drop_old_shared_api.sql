-- 0062 · Fuera la API vieja de Compartidas (auditoría 2026-11-15, BE-6).
--
-- La app solo llama shared_add_movement y shared_edit_movement (0035) desde
-- hace muchas versiones. Lo viejo seguía ejecutable por `authenticated`, con
-- reglas viejas (sin `kind` ni las reglas del fondo):
--   · shared_add_expense (0029): nadie la llama, ni la app ni el SQL → drop.
--   · shared_put_expense de 15 argumentos (0029): solo la llamaba
--     shared_add_expense → drop. La de 16 (con p_kind) se queda: la usan
--     shared_add_movement y shared_materialize.
--   · shared_edit_expense (0032): shared_edit_movement la llama por dentro
--     (security definer, dueño postgres), así que NO se borra: solo se le
--     quita el permiso a la app.
-- Comprobado en prod el 2026-11-16 (pg_proc y prosrc).
--
-- Lleva `drop`: Root la pega en el SQL Editor (dump antes), cuando no quede
-- ningún teléfono con una versión anterior a 0035. Re-ejecutable.

drop function if exists public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb);
drop function if exists public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text);
drop function if exists public.shared_add_expense(text, text, text, bigint, text, text, date, jsonb, text, text, bigint, numeric, text, text);
drop function if exists public.shared_put_expense(text, text, text, text, bigint, text, bigint, numeric, text, text, date, jsonb, text, uuid);
drop function if exists public.shared_put_expense(text, text, text, text, bigint, text, text, bigint, numeric, text, text, date, jsonb, text, uuid);

revoke all on function public.shared_edit_expense(text, text, text, bigint, text, text, date, jsonb, text, text)
  from public, anon, authenticated;
