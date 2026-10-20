-- Varias cuentas en los datos de pago de Compartidas (docs/COMPARTIDAS.md). Re-ejecutable.
--
-- Cada persona puede guardar hasta 5 cuentas, nacionales (banco, billetera,
-- llave Bre-B) e internacionales (cuenta con IBAN/SWIFT, PayPal, Wise), en
-- settings.pay_accounts. Las columnas de 0028 siguen con la primera cuenta
-- nacional para las versiones viejas de la app.
--
-- shared_snapshot no cambia: la lista llega aparte por shared_pay_accounts,
-- con la misma regla que 0028 (solo los miembros ACTIVOS de una cuenta
-- compartida de quien llama, nunca invitados pendientes ni quien salió).

alter table public.settings add column if not exists pay_accounts jsonb;

alter table public.settings drop constraint if exists settings_pay_accounts_check;
alter table public.settings add constraint settings_pay_accounts_check check (
  pay_accounts is null or (
    jsonb_typeof(pay_accounts) = 'array'
    and jsonb_array_length(pay_accounts) <= 5
    and octet_length(pay_accounts::text) <= 2000
  )
);

-- Member id → sus cuentas, para cada cuenta compartida activa de quien llama.
create or replace function public.shared_pay_accounts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
begin
  return coalesce((
    select jsonb_object_agg(x.id, p.pay_accounts)
    from public.shared_members m
    join public.shared_members x on x.group_id = m.group_id and x.status = 'active'
    join public.settings p on p.user_id = x.user_id
    where m.user_id = uid and m.status = 'active'
      and jsonb_typeof(p.pay_accounts) = 'array' and jsonb_array_length(p.pay_accounts) > 0
  ), '{}'::jsonb);
end;
$$;

revoke all on function public.shared_pay_accounts() from public, anon;
grant execute on function public.shared_pay_accounts() to authenticated;
