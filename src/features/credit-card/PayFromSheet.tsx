import { useT } from '@/i18n/language';
import { BottomSheet, SheetTopBar } from '@/features/settings/ui';
import type { PaymentMethod } from '@/domain/types';

/**
 * "¿De qué cuenta salió el pago?" (audit 2026-11-15, FIN-1b, Root's D11 a).
 * Tarjetas asks it on "Marcar pagado"; Movimientos when the last purchase of
 * a statement is ticked (2026-11-23). null = "Solo marcar pagado".
 */
export function PayFromSheet({ accounts, onPick, onClose }: {
  accounts: readonly PaymentMethod[];
  onPick: (fromId: string | null) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <BottomSheet label={t('card.payFromTitle')} onClose={onClose}>
      <SheetTopBar title={t('card.payFromTitle')} onCancel={onClose} />
      <p style={{ margin: '14px 0 12px', fontSize: 'var(--text-sm)', lineHeight: 1.45, color: 'var(--text-muted)' }}>
        {t('card.payFromHint')}
      </p>
      <div data-testid="pay-from" style={{ display: 'grid', gap: 8 }}>
        {accounts.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onPick(m.id)}
            style={{
              minHeight: 50, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'var(--surface)',
              color: 'var(--text)', fontWeight: 600, fontSize: 'var(--text-md)', fontFamily: 'inherit', cursor: 'pointer',
              textAlign: 'left', padding: '0 16px',
            }}
          >
            {m.name}
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid="pay-from-none"
        onClick={() => onPick(null)}
        style={{ marginTop: 8, width: '100%', minHeight: 44, border: 'none', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--text-md)', cursor: 'pointer' }}
      >
        {t('card.payFromNone')}
      </button>
    </BottomSheet>
  );
}
