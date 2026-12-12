import { IconArrowsLeftRight, IconCash, IconDots } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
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
          <p data-testid="inbox-cash-hint" style={{ margin: '10px 4px 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', textAlign: 'center' }}>
            {t('inbox.cashHint')}
          </p>
          <button
            type="button"
            data-testid="inbox-to-cash"
            onClick={() => review.toCash()}
            disabled={review.busy}
            style={{
              width: '100%', marginTop: 6, height, border: 'none', borderRadius: 14, cursor: 'pointer',
              background: 'var(--surface-sunken)', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >
            <IconCash size={16} stroke={2.2} aria-hidden />{t('inbox.toCash')}
          </button>
        </>
      )}
      {twin && (
        <p data-testid="inbox-between-hint" style={{ margin: '10px 4px 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', textAlign: 'center' }}>
          {t('inbox.betweenHint')}
        </p>
      )}
      <button
        type="button"
        onClick={() => review.betweenAccounts()}
        disabled={review.busy}
        style={{
          width: '100%', marginTop: 6, height, border: 'none', borderRadius: 14, cursor: 'pointer',
          background: twin ? 'var(--surface-sunken)' : 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        }}
      >
        <IconArrowsLeftRight size={16} stroke={2.2} aria-hidden />{t('inbox.betweenAccounts')}
      </button>
    </>
  );
}

/**
 * The end of the one-by-one card (design review 2026-11-10): always two
 * buttons and a "⋯" menu. The blue one is the likeliest answer for that
 * message (a retiro: Pasar a efectivo; one half of a move between your
 * accounts: Es entre mis cuentas; anything else: Anotar), the rest waits in ⋯.
 */
export function InboxActions({ review, d }: { review: InboxReview; d: Draft }) {
  const t = useT();
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [d.entry.id]);
  const twin = review.twinOf(d) !== null;
  const cash = review.withdrawal(d) && d.complete && d.currency === review.mainCurrency;
  const recordLabel = t(d.status === 'pending' ? 'inbox.schedule' : 'inbox.record');
  type Action = { key: string; label: string; run: () => void; enabled: boolean; testId?: string };
  const accept: Action = { key: 'accept', label: recordLabel, run: () => void review.accept(), enabled: review.canAccept };
  const discard: Action = { key: 'discard', label: t('inbox.discard'), run: () => void review.discard(), enabled: !review.busy };
  const between: Action = { key: 'between', label: t('inbox.betweenAccounts'), run: () => void review.betweenAccounts(), enabled: !review.busy };
  const toCash: Action = { key: 'cash', label: t('inbox.toCash'), run: () => void review.toCash(), enabled: !review.busy, testId: 'inbox-to-cash' };
  const primary = cash ? toCash : twin ? between : accept;
  const secondary = cash ? { ...accept, label: t('inbox.wasSpend') } : twin ? accept : discard;
  const rest = [discard, between].filter((a) => a.key !== primary.key && a.key !== secondary.key);
  const hint = cash ? t('inbox.cashHint') : twin ? t('inbox.betweenHint') : null;

  return (
    <>
      {hint && (
        <p data-testid={cash ? 'inbox-cash-hint' : 'inbox-between-hint'} style={{ margin: '10px 4px 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
          {hint}
        </p>
      )}
      {menu && (
        <div role="menu" aria-label={t('inbox.more')} style={{ marginTop: 12, background: 'var(--surface-sunken)', borderRadius: 14, overflow: 'hidden' }}>
          {rest.map((a, i) => (
            <button
              key={a.key}
              type="button"
              role="menuitem"
              onClick={() => { setMenu(false); a.run(); }}
              disabled={!a.enabled}
              style={{
                width: '100%', height: 46, padding: '0 14px', border: 'none', borderTop: i ? '1px solid var(--line)' : 'none',
                background: 'none', textAlign: 'left', fontSize: 'var(--fs-15)', fontWeight: 500, cursor: 'pointer',
                color: a.key === 'discard' ? 'var(--danger-text)' : 'var(--text)',
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button
          type="button"
          aria-label={t('inbox.more')}
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
          style={{
            flex: 'none', width: 50, height: 50, borderRadius: 14, border: 'none', cursor: 'pointer',
            background: 'var(--surface-sunken)', color: 'var(--text)', display: 'grid', placeItems: 'center',
          }}
        >
          <IconDots size={20} stroke={2} aria-hidden />
        </button>
        <button
          type="button"
          onClick={secondary.run}
          disabled={!secondary.enabled}
          style={{
            flex: 1, height: 50, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none',
            fontWeight: 600, fontSize: 'var(--fs-15)', cursor: secondary.enabled ? 'pointer' : 'not-allowed',
            color: secondary.enabled ? 'var(--text)' : 'var(--text-dim)',
          }}
        >
          {secondary.label}
        </button>
        <button
          type="button"
          data-testid={primary.testId}
          onClick={primary.run}
          disabled={!primary.enabled}
          style={{
            flex: 1.5, height: 50, borderRadius: 14, border: 'none', fontWeight: 600, fontSize: 'var(--fs-15)',
            cursor: primary.enabled ? 'pointer' : 'not-allowed',
            background: primary.enabled ? 'var(--action)' : 'var(--surface-sunken)',
            color: primary.enabled ? 'var(--on-action)' : 'var(--text-dim)',
          }}
        >
          {primary.label}
        </button>
      </div>
    </>
  );
}
