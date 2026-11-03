import { formatMoney } from '@/domain/money/format';
import type { DailyAllowance } from '@/domain/period/today';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';

/**
 * "Puedes gastar hoy" (novedades-producto plan, 1.4.0): under the hero, on
 * the period running now. The bar is what today already took of it: green,
 * ochre past 70 %, red once it's over.
 */
export function TodayCard({ allowance, period, noIncome = false }: {
  allowance: DailyAllowance;
  /** "la quincena" / "el mes": paid once a month, nobody calls it a quincena (audit C-3). */
  period: string;
  /** The period has no income at all yet: no figure, just how to get one (audit C-5). */
  noIncome?: boolean;
}) {
  const t = useT();
  const { perDay, spentToday, cardToday, short, days } = allowance;
  const ratio = perDay > 0 ? spentToday / perDay : spentToday > 0 ? 2 : 0;
  const tone = short || ratio > 1 ? 'danger' : ratio > 0.7 ? 'q25' : 'positive';
  const toneText = tone === 'danger' ? 'var(--danger-text)' : tone === 'q25' ? 'var(--q25-text)' : 'var(--positive-text)';
  const note = short
    ? fill(t('today.shortNote'), { period })
    : days <= 1 ? fill(t('today.noteLast'), { period })
      : days === 2 ? fill(t('today.noteOne'), { period })
        : fill(t('today.note'), { n: days - 1, period });
  return (
    <section
      data-testid="today-allowance"
      aria-label={t('today.title')}
      style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 20, padding: 14, marginBottom: 12 }}
    >
      {noIncome ? (
        <>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{t('today.title')}</span>
          <p data-testid="today-no-income" style={{ margin: '6px 0 0', fontSize: 14, lineHeight: 1.4, color: 'var(--text)' }}>
            {fill(t('today.noIncome'), { period })}
          </p>
        </>
      ) : (<>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{t('today.title')}</span>
          <span
            className="figures"
            data-testid="today-amount"
            style={{ display: 'block', marginTop: 4, fontSize: short ? 17 : 26, fontWeight: 700, letterSpacing: '-0.02em', color: toneText }}
          >
            {short ? t('today.short') : formatMoney(perDay)}
          </span>
        </span>
        <span style={{ textAlign: 'right', flex: 'none' }}>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{t('today.spent')}</span>
          <span className="figures" data-testid="today-spent" style={{ display: 'block', marginTop: 4, fontSize: 16, fontWeight: 700 }}>
            {formatMoney(spentToday)}
          </span>
          {cardToday > 0 && (
            <span className="figures" data-testid="today-card" style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>
              {fill(t('today.card'), { amount: formatMoney(cardToday) })}
            </span>
          )}
        </span>
      </div>
      <div
        role="meter"
        aria-label={t('today.spent')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.round(ratio * 100))}
        aria-valuetext={`${formatMoney(spentToday)} / ${formatMoney(perDay)}`}
        style={{ height: 8, borderRadius: 4, background: 'var(--surface-sunken)', overflow: 'hidden', marginTop: 10 }}
      >
        <span style={{
          display: 'block', height: '100%', borderRadius: 4, width: `${Math.min(100, ratio * 100)}%`,
          background: `var(--${tone})`, transition: 'width var(--dur-med) var(--ease-spring-out)',
        }} />
      </div>
      <p style={{ margin: '8px 0 0', fontSize: 12, lineHeight: 1.4, color: 'var(--text-muted)' }}>{note}</p>
      </>)}
    </section>
  );
}
