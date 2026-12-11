import { useState, type CSSProperties } from 'react';
import { formatMoney } from '@/domain/money/format';
import { balanceAmount, type Transaction } from '@/domain/types';
import type { DailyAllowance } from '@/domain/period/today';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { daysLeftText } from '@/lib/daysLeftText';
import { shortDay } from '@/lib/formatShortDate';
import type { Look } from '@/lib/look';

/**
 * Inicio's hero (rediseño minimalista 2026-12-10): "Puedes gastar hoy" as
 * the one big figure, drawn three ways by the look (lib/look.ts):
 *
 *  a  Tarjeta  — on the indigo card, the period as a pill, the days as ticks
 *  b  Al aire  — the same, straight on the background
 *  c  Grafito  — the date and the period on top, the days as a strip, then the figure
 *
 * The ticks: one per day of the period, as tall as what went that day, today
 * in amber (the one place amber means Hoy), the days to come a thin dash.
 * Everything the old TodayCard did stays: tapping "Hoy llevas" lists today's items,
 * "Hoy mejor no gastar" when what's due already takes the rest, and the
 * period with no income yet explains how to get a figure.
 */
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function HomeHero({ look, allowance, period, periodName, noIncome, bars, today, items, daysLeft }: {
  look: Look;
  allowance: DailyAllowance;
  /** "la quincena" / "el mes". */
  period: string;
  /** "Quincena del 10", "Diciembre". */
  periodName: string;
  noIncome: boolean;
  bars: Array<{ date: string; amount: number }>;
  today: string;
  items: Transaction[];
  daysLeft: number;
}) {
  const t = useT();
  const [list, setList] = useState(false);
  const { perDay, spentToday, cardToday, short } = allowance;
  const over = !short && perDay > 0 && spentToday > perDay;
  const onCard = look === 'a';
  const ink = onCard ? 'var(--on-hero)' : 'var(--text)';
  const soft = onCard ? 'color-mix(in srgb, var(--on-hero) 78%, transparent)' : 'var(--text-muted)';

  const figure = noIncome ? (
    <p data-testid="today-no-income" style={{ margin: '6px 0 0', fontSize: 'var(--fs-17)', lineHeight: 1.4, color: ink }}>
      {fill(t('today.noIncome'), { period })}
    </p>
  ) : (
    <span
      className="figures"
      data-testid="today-amount"
      style={{
        display: 'block', fontSize: short ? 'var(--fs-22)' : look === 'c' ? 'var(--fs-34)' : 48, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1,
        marginTop: 4, color: over && !onCard ? 'var(--danger-text)' : ink,
      }}
    >
      {short ? t('today.short') : formatMoney(perDay)}
    </span>
  );

  const spent = !noIncome && (
    <button
      type="button"
      data-testid="today-spent-button"
      aria-expanded={list}
      onClick={() => setList((v) => !v)}
      style={{ padding: '4px 0', minHeight: 32, border: 'none', background: 'none', font: 'inherit', fontSize: 'var(--fs-13)', color: soft, cursor: 'pointer', textAlign: 'left' }}
    >
      {t('today.spent')} <span className="figures" data-testid="today-spent" style={{ color: ink, fontWeight: 600 }}>{formatMoney(spentToday)}</span>
      {!short && perDay > 0 && <span className="figures"> {fill(t('today.ofTotal'), { amount: formatMoney(perDay) })}</span>}
      {cardToday > 0 && <span className="figures" data-testid="today-card">{' · '}{fill(t('today.card'), { amount: formatMoney(cardToday) })}</span>}
      <span aria-hidden style={{ display: 'inline-block', marginLeft: 4, transform: list ? 'rotate(90deg)' : 'none', transition: 'transform var(--dur-med)' }}>›</span>
    </button>
  );

  const itemList = list && (
    <ul data-testid="today-items" aria-label={t('today.spent')} style={{ listStyle: 'none', margin: '4px 0 6px', padding: 0 }}>
      {items.length === 0 && <li style={{ fontSize: 'var(--fs-13)', color: soft, padding: '4px 0' }}>{t('today.nothing')}</li>}
      {items.map((tx) => (
        <li key={tx.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 'var(--fs-13)', padding: '5px 0', borderTop: `0.5px solid ${onCard ? 'color-mix(in srgb, var(--on-hero) 25%, transparent)' : 'var(--line)'}`, color: ink }}>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept}</span>
          <span className="figures" style={{ flex: 'none', fontWeight: 600 }}>{formatMoney(balanceAmount(tx))}</span>
        </li>
      ))}
    </ul>
  );

  const shortNote = short && (
    <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-12)', lineHeight: 1.4, color: soft }}>{fill(t('today.shortNote'), { period })}</p>
  );
  const ticks = bars.length > 1 && <DayTicks bars={bars} today={today} onCard={onCard} />;
  const tickLabels = bars.length > 1 && (
    <div aria-hidden style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 'var(--fs-12)', color: soft }}>
      <span>{shortDay(bars[0]!.date)}</span>
      {/* Alone on its line, so it starts with a capital (copy rule). */}
      <span>{capitalize(daysLeftText(t, daysLeft))}</span>
      <span>{shortDay(bars[bars.length - 1]!.date)}</span>
    </div>
  );
  const pill = (
    <span style={{
      flex: 'none', fontSize: 'var(--fs-12)', fontWeight: 600, padding: '4px 10px', borderRadius: 999, whiteSpace: 'nowrap',
      background: onCard ? 'color-mix(in srgb, var(--on-hero) 16%, transparent)' : 'var(--surface)', color: onCard ? 'var(--on-hero)' : 'var(--text-muted)',
    }}>{periodName}</span>
  );

  if (look === 'c') {
    return (
      <section data-testid="today-allowance" data-tour="hoy" aria-label={t('today.title')} style={{ marginBottom: 12 }}>
        <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{dateLabel(today, t, 'long')}</span>
        <span style={{ display: 'block', fontSize: 'var(--fs-22)', fontWeight: 600, letterSpacing: '-0.02em', marginBottom: 10 }}>{periodName}</span>
        {bars.length > 1 && <DayStrip bars={bars} today={today} />}
        <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius-card)', padding: '14px 16px 10px', marginTop: 12 }}>
          <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('today.title')}</span>
          {figure}
          {spent}
          {itemList}
          {shortNote}
        </div>
      </section>
    );
  }

  const box: CSSProperties = onCard
    ? { background: 'linear-gradient(160deg, var(--hero-card), var(--hero-card-2))', color: 'var(--on-hero)', borderRadius: 'var(--radius-card)', padding: '18px 18px 14px' }
    : { padding: '6px 4px 4px' };
  return (
    <section data-testid="today-allowance" data-tour="hoy" aria-label={t('today.title')} style={{ ...box, marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500, color: soft }}>{t('today.title')}</span>
        {pill}
      </div>
      {figure}
      {spent}
      {itemList}
      {shortNote}
      {ticks}
      {tickLabels}
    </section>
  );
}

/** Tarjeta and Al aire: one tick per day, as tall as what went that day. */
function DayTicks({ bars, today, onCard }: { bars: Array<{ date: string; amount: number }>; today: string; onCard: boolean }) {
  const max = Math.max(1, ...bars.map((b) => b.amount));
  const base = onCard ? 'var(--on-hero)' : 'var(--q10)';
  return (
    <div aria-hidden data-testid="today-ticks" style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 30, marginTop: 10 }}>
      {bars.map((b) => {
        const future = b.date > today;
        const isToday = b.date === today;
        const h = isToday ? 30 : future ? 6 : Math.max(8, Math.round(8 + (b.amount / max) * 18));
        return (
          <span key={b.date} style={{
            flex: 1, height: h, borderRadius: 3,
            background: isToday ? 'var(--q25)' : base, opacity: isToday ? 1 : future ? 0.2 : 0.55,
          }} />
        );
      })}
    </div>
  );
}

/** Grafito: the period's days as a strip of letters and numbers, today in amber, a dot where something went. */
function DayStrip({ bars, today }: { bars: Array<{ date: string; amount: number }>; today: string }) {
  const t = useT();
  const letters = t('today.weekLetters');
  return (
    <div aria-hidden data-testid="today-strip" style={{ display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: 2 }}>
      {bars.map((b) => {
        const d = new Date(`${b.date}T12:00:00`);
        const isToday = b.date === today;
        const future = b.date > today;
        return (
          <span key={b.date} style={{
            flex: 'none', width: 40, height: 58, borderRadius: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
            background: isToday ? 'var(--q25)' : 'var(--surface)', color: isToday ? 'var(--on-accent)' : future ? 'var(--text-faint)' : 'var(--text)',
          }}>
            <span style={{ fontSize: 'var(--fs-12)', opacity: 0.8 }}>{letters[d.getDay()]}</span>
            <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 600 }}>{d.getDate()}</span>
            <span style={{ width: 4, height: 4, borderRadius: 2, background: b.amount > 0 && !isToday ? 'var(--q10)' : 'transparent' }} />
          </span>
        );
      })}
    </div>
  );
}
