import { IconArrowsLeftRight, IconCash } from '@tabler/icons-react';
import { useT } from '@/i18n/language';
import type { Draft } from './review';
import type { InboxReview } from './useInboxReview';

/**
 * "Es entre mis cuentas" under Descartar/Anotar (A-3): a move between your
 * own accounts isn't recorded. Tinted when its other half is waiting too.
 */
export function BetweenAccountsButton({ review, d, height = 40 }: { review: InboxReview; d: Draft; height?: number }) {
  const t = useT();
  const twin = review.twinOf(d) !== null;
  const cash = review.withdrawal(d) && d.complete && d.currency === review.mainCurrency;
  return (
    <>
      {cash && (
        <>
          <p data-testid="inbox-cash-hint" style={{ margin: '10px 4px 0', fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
            {t('inbox.cashHint')}
          </p>
          <button
            type="button"
            data-testid="inbox-to-cash"
            onClick={() => review.toCash()}
            disabled={review.busy}
            style={{
              width: '100%', marginTop: 6, height, border: 'none', borderRadius: 12, cursor: 'pointer',
              background: 'var(--surface-sunken)', color: 'var(--q10-text)', fontWeight: 700, fontSize: 14,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >
            <IconCash size={16} stroke={2.2} aria-hidden />{t('inbox.toCash')}
          </button>
        </>
      )}
      {twin && (
        <p data-testid="inbox-between-hint" style={{ margin: '10px 4px 0', fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
          {t('inbox.betweenHint')}
        </p>
      )}
      <button
        type="button"
        onClick={() => review.betweenAccounts()}
        disabled={review.busy}
        style={{
          width: '100%', marginTop: 6, height, border: 'none', borderRadius: 12, cursor: 'pointer',
          background: twin ? 'var(--surface-sunken)' : 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 14,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        }}
      >
        <IconArrowsLeftRight size={16} stroke={2.2} aria-hidden />{t('inbox.betweenAccounts')}
      </button>
    </>
  );
}
