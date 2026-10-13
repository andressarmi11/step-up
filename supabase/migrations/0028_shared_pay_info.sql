-- Datos de pago en Cuentas compartidas (docs/COMPARTIDAS.md). Re-ejecutable.
--
-- Cada persona guarda UNA vez dónde recibe pagos (banco, tipo de cuenta y
-- número o llave Bre-B), en su fila de settings, que sincroniza como el
-- resto del perfil. Nadie lee settings ajenos (RLS de siempre: solo la
-- propia fila); los miembros ACTIVOS de una cuenta compartida los ven a
-- través de shared_snapshot, que solo devuelve las cuentas de quien llama.
-- Quien invitaste y no ha aceptado, o quien salió, no los ve ni se muestran.

alter table public.settings
  add column if not exists pay_bank text,
  add column if not exists pay_account_type text,
  add column if not exists pay_account text;

alter table public.settings drop constraint if exists settings_pay_info_check;
alter table public.settings add constraint settings_pay_info_check check (
  (pay_bank is null or char_length(pay_bank) between 1 and 40)
  and (pay_account is null or char_length(pay_account) between 1 and 60)
  and (pay_account_type is null or pay_account_type in ('savings', 'checking', 'wallet', 'key'))
);

-- ── Leer: lo de 0024 más los datos de pago de cada miembro activo ──────
create or replace function public.shared_snapshot() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.shared_require_uid();
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  return jsonb_build_object(
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'type', g.type, 'currency', g.currency,
        'invite_code', g.invite_code, 'created_at', g.created_at, 'me_id', m.id,
        'members', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', x.id, 'user_id', x.user_id, 'email', x.email, 'display_name', x.display_name,
            'role', x.role, 'status', x.status,
            'pay_info', case when x.status = 'active' and p.pay_account is not null and p.pay_bank is not null then
              jsonb_build_object('bank', p.pay_bank, 'account_type', p.pay_account_type, 'number', p.pay_account)
            end
          ) order by x.created_at, x.id), '[]'::jsonb)
          from public.shared_members x
          left join public.settings p on p.user_id = x.user_id
          where x.group_id = g.id
        ),
        'expenses', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', e.id, 'concept', e.concept, 'category_key', e.category_key, 'category_name', e.category_name,
            'amount', e.amount, 'currency', e.currency,
            'original_currency', e.original_currency, 'original_amount', e.original_amount, 'fx_rate', e.fx_rate,
            'paid_by', e.paid_by, 'split_mode', e.split_mode, 'date', e.date,
            'recurring_id', e.recurring_id, 'created_at', e.created_at,
            'splits', (
              select coalesce(jsonb_agg(jsonb_build_object('member_id', s.member_id, 'amount', s.amount, 'pct', s.pct)), '[]'::jsonb)
              from public.shared_splits s where s.expense_id = e.id
            )
          ) order by e.date desc, e.created_at desc), '[]'::jsonb)
          from public.shared_expenses e where e.group_id = g.id
        ),
        'recurring', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', r.id, 'concept', r.concept, 'frequency', r.frequency, 'start_date', r.start_date,
            'next_date', public.shared_rec_date(r.start_date, r.frequency, r.next_n)
          ) order by r.created_at), '[]'::jsonb)
          from public.shared_recurring r where r.group_id = g.id and r.active
        ),
        'settlements', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', t.id, 'from', t.from_member, 'to', t.to_member, 'amount', t.amount, 'currency', t.currency,
            'method', t.method, 'date', t.date, 'created_at', t.created_at
          ) order by t.date desc, t.created_at desc), '[]'::jsonb)
          from public.shared_settlements t where t.group_id = g.id
        )
      ) order by g.created_at desc)
      from public.shared_members m join public.shared_groups g on g.id = m.group_id
      where m.user_id = uid and m.status = 'active'
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'member_id', m.id, 'group_id', g.id, 'group_name', g.name, 'group_type', g.type,
        'inviter_name', coalesce(inv.display_name, ''),
        'member_count', (select count(*) from public.shared_members c where c.group_id = g.id and c.status <> 'left')
      ) order by m.created_at desc)
      from public.shared_members m
      join public.shared_groups g on g.id = m.group_id
      left join public.shared_members inv on inv.id = m.invited_by
      where m.status = 'pending'
        and (m.user_id = uid or (m.user_id is null and mail <> '' and lower(m.email) = mail))
        and not exists (
          select 1 from public.shared_members a where a.group_id = m.group_id and a.user_id = uid and a.status = 'active'
        )
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_snapshot() from public, anon;
grant execute on function public.shared_snapshot() to authenticated;
