import { formatMoney } from '@/domain/money/format';
import { balanceAmount, type Transaction } from '@/domain/types';
import type { DailyAllowance } from '@/domain/period/today';
import { useState } from 'react';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';

/**
 * "Puedes gastar hoy" (novedades-producto plan, 1.4.0): under the hero, on
 * the period running now. The bar is what today already took of it: green,
 * ochre past 70 %, red once it's over.
 */
export function TodayCard({ allowance, period, noIncome = false, bars, today, color = '--q10-text', items = [] }: {
  allowance: DailyAllowance;
  /** What "Hoy llevas" adds up: tapping it lists them (1.21.0). */
  items?: Transaction[];
  /** Esencial: what went on each day of the period, drawn as bars with today lit. */
  bars?: Array<{ date: string; amount: number }>;
  today?: string;
  /** The running quincena's colour (a token name): the amount and today's bar. */
  color?: string;
  /** "la quincena" / "el mes": paid once a month, nobody calls it a quincena (audit C-3). */
  period: string;
  /** The period has no income at all yet: no figure, just how to get one (audit C-5). */
  noIncome?: boolean;
}) {
  const t = useT();
  // Design review 2026-11-10: one thin bar for today; the days open on tap.
  const [days14, setDays14] = useState(false);
  const [list, setList] = useState(false);
  const { perDay, spentToday, cardToday, short, days } = allowance;
  const ratio = perDay > 0 ? spentToday / perDay : spentToday > 0 ? 2 : 0;
  const tone = short || ratio > 1 ? 'danger' : ratio > 0.7 ? 'q25' : 'positive';
  const note = short
    ? fill(t('today.shortNote'), { period })
    : days <= 1 ? fill(t('today.noteLast'), { period })
      : days === 2 ? fill(t('today.noteOne'), { period })
        : fill(t('today.note'), { n: days - 1, period });
  return (
    <section
      data-testid="today-allowance"
      data-tour="hoy"
      aria-label={t('today.title')}
      style={{ background: 'var(--surface)', borderRadius: 'var(--radius-card)', padding: '14px 16px 12px', marginBottom: 12 }}
    >
      {noIncome ? (
        <>
          <span style={{ display: 'block', fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-muted)' }}>{t('today.title')}</span>
          <p data-testid="today-no-income" style={{ margin: '6px 0 0', fontSize: 'var(--fs-15)', lineHeight: 1.4, color: 'var(--text)' }}>
            {fill(t('today.noIncome'), { period })}
          </p>
        </>
      ) : (<>
      <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>{t('today.title')}</span>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2, flexWrap: 'wrap' }}>
        <span
          className="figures"
          data-testid="today-amount"
          style={{ fontSize: short ? 'var(--fs-17)' : 'var(--fs-22)', fontWeight: 700, letterSpacing: '-0.02em', color: short || ratio > 1 ? 'var(--danger-text)' : `var(${color})` }}
        >
          {short ? t('today.short') : formatMoney(perDay)}
        </span>
        <button
          type="button"
          data-testid="today-spent-button"
          aria-expanded={list}
          onClick={() => setList((v) => !v)}
          style={{ padding: '6px 0', minHeight: 32, border: 'none', background: 'none', font: 'inherit', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', cursor: 'pointer', textAlign: 'left' }}
        >
          {t('today.spent')} <span className="figures" data-testid="today-spent">{formatMoney(spentToday)}</span>
          {cardToday > 0 && (
            <span className="figures" data-testid="today-card">{' · '}{fill(t('today.card'), { amount: formatMoney(cardToday) })}</span>
          )}
          <span aria-hidden style={{ display: 'inline-block', marginLeft: 4, transform: list ? 'rotate(90deg)' : 'none', transition: 'transform var(--dur-med)' }}>›</span>
        </button>
      </div>
      {list && (
        <ul data-testid="today-items" aria-label={t('today.spent')} style={{ listStyle: 'none', margin: '6px 0 4px', padding: 0 }}>
          {items.length === 0 && (
            <li style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', padding: '4px 0' }}>{t('today.nothing')}</li>
          )}
          {items.map((tx) => (
            <li key={tx.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 'var(--fs-13)', padding: '5px 0', borderTop: '0.5px solid var(--line)' }}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept}</span>
              <span className="figures" style={{ flex: 'none', fontWeight: 600 }}>{formatMoney(balanceAmount(tx))}</span>
            </li>
          ))}
        </ul>
      )}
      <div
        role="meter"
        aria-label={t('today.spent')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.round(ratio * 100))}
        aria-valuetext={`${formatMoney(spentToday)} / ${formatMoney(perDay)}`}
        style={{ height: 6, borderRadius: 3, background: 'var(--surface-sunken)', overflow: 'hidden', marginTop: 10 }}
      >
        <span style={{
          display: 'block', height: '100%', borderRadius: 3, width: `${Math.min(100, ratio * 100)}%`,
          background: `var(--${tone})`, transition: 'width var(--dur-med) var(--ease-spring-out)',
        }} />
      </div>
      {bars && bars.length > 1 && (
        <>
          <button
            type="button"
            data-testid="today-days"
            aria-expanded={days14}
            onClick={() => setDays14((v) => !v)}
            style={{ display: 'block', margin: '4px 0 -8px', padding: '8px 0', minHeight: 36, border: 'none', background: 'none', font: 'inherit', fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-muted)', cursor: 'pointer' }}
          >
            {t(days14 ? 'today.hideDays' : 'today.seeDays')}
          </button>
          {days14 && <DayBars bars={bars} today={today} color={short || ratio > 1 ? '--danger' : color.replace('-text', '')} />}
        </>
      )}
      {short && <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-12)', lineHeight: 1.4, color: 'var(--text-muted)' }}>{note}</p>}
      </>)}
    </section>
  );
}

/**
 * One bar per day of the period, today lit in the quincena colour, the days
 * before in grey and the days to come as a thin dash (Esencial lámina 1).
 */
function DayBars({ bars, today, color }: { bars: Array<{ date: string; amount: number }>; today?: string; color: string }) {
  const t = useT();
  const max = Math.max(1, ...bars.map((b) => b.amount));
  const label = (iso: string) => shortDay(iso);
  const todayIdx = today ? bars.findIndex((b) => b.date === today) : -1;
  return (
    <div aria-hidden style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 48 }}>
        {bars.map((b) => {
          const future = today ? b.date > today : false;
          const isToday = b.date === today;
          const h = future ? 2 : Math.max(3, Math.round((b.amount / max) * 46));
          return (
            <span
              key={b.date}
              style={{
                flex: 1, height: h, borderRadius: 2,
                background: isToday ? `var(${color})` : future ? 'var(--line)' : 'var(--line-strong)',
              }}
            />
          );
        })}
      </div>
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', marginTop: 5, fontSize: 'var(--fs-12)', color: 'var(--text-faint)' }}>
        <span>{label(bars[0]!.date)}</span>
        {todayIdx > 0 && todayIdx < bars.length - 1 && (
          <span style={{ position: 'absolute', left: `${((todayIdx + 0.5) / bars.length) * 100}%`, transform: 'translateX(-50%)', color: `var(${color})`, fontWeight: 600 }}>
            {t('today.todayShort')}
          </span>
        )}
        <span>{label(bars[bars.length - 1]!.date)}</span>
      </div>
    </div>
  );
}
