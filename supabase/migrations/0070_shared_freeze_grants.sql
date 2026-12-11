-- Auditoría 2026-12-11 · Mesa C · SEC-1. Aplicada en prod por el conector
-- (2026-12-11, registrada como 20261211193801).
-- shared_freezes y shared_notices (0069) quedaron con los permisos por defecto
-- de Supabase (anon y authenticated con SELECT/INSERT/UPDATE/DELETE y además
-- TRUNCATE, TRIGGER y REFERENCES). RLS sin políticas ya bloquea las filas,
-- pero TRUNCATE no pasa por RLS. Mismo criterio que 0038: solo las funciones
-- del servidor (SECURITY DEFINER) tocan estas tablas.
--
-- Deshacer: grant all on table public.shared_freezes, public.shared_notices to anon, authenticated;

revoke all on table public.shared_freezes from anon, authenticated;
revoke all on table public.shared_notices from anon, authenticated;
