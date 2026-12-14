import { useState, type CSSProperties } from 'react';
import { formatMoney } from '@/domain/money/format';
import { balanceAmount, type Transaction } from '@/domain/types';
import { todayLeft, type DailyAllowance } from '@/domain/period/today';
import { useLanguage, useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { daysLeftText } from '@/lib/daysLeftText';
import type { Look } from '@/lib/look';

/**
 * Inicio's hero, as the prototype draws it (rediseño minimalista, 1.42.0):
 * "Puedes gastar hoy" as the one big figure (what's left of today's
 * allowance, or "Te pasaste hoy" and by how much), three ways by the look:
 *
 *  a  Tarjeta  — on the indigo card, the period as a pill, the days as ticks
 *  b  Al aire  — centred on the background, "Hoy llevas" as a pill
 *  c  Grafito  — the date, the period as the title and the days as a strip;
 *                the figure goes into the grouped card under it (Dashboard)
 *
 * The ticks: one per day of the period, today taller and in amber (the one
 * place amber means Hoy), the days gone darker than the days to come.
 * Tapping "Hoy llevas" lists today's items, "Hoy mejor no gastar" when what's
 * due takes the rest, and a period with no income yet says how to get a figure.
 */
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Miércoles 16" or, with the month, "Miércoles 16 de Diciembre" (weekday and month capitalised). */
export function weekdayLabel(iso: string, language: string, withMonth = false): string {
  const parts = new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-CO', {
    weekday: 'long', day: 'numeric', ...(withMonth ? { month: 'long' as const } : {}), timeZone: 'UTC',
  }).formatToParts(new Date(`${iso}T12:00:00Z`));
  return parts.map((p) => (p.type === 'weekday' || p.type === 'month' ? capitalize(p.value) : p.value)).join('').replace(/,/g, '');
}

export function HomeHero({ look, allowance, period, periodName, noIncome, bars, today, items, daysLeft, picked, onPick }: {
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
  /** Grafito: the day picked on the strip, and how to pick another. */
  picked?: string;
  onPick?: (date: string) => void;
}) {
  const t = useT();
  const { language } = useLanguage();
  const [list, setList] = useState(false);
  const { perDay, spentToday, cardToday, short } = allowance;
  const { over, amount: left } = todayLeft(allowance);
  const label = over ? t('today.over') : t('today.title');
  const onCard = look === 'a';
  const ink = onCard ? 'var(--on-hero)' : 'var(--text)';
  const soft = onCard ? 'color-mix(in srgb, var(--on-hero) 85%, transparent)' : 'var(--text-muted)';

  const figure = noIncome ? (
    <p data-testid="today-no-income" style={{ margin: 0, fontSize: 'var(--fs-17)', lineHeight: 1.4, color: ink }}>
      {fill(t('today.noIncome'), { period })}
    </p>
  ) : (
    <span
      className="figures"
      data-testid="today-amount"
      style={{
        display: 'block', fontSize: short ? 'var(--fs-22)' : look === 'c' ? 'var(--fs-34)' : 52, fontWeight: 500,
        letterSpacing: look === 'c' ? '-0.02em' : '-0.035em', lineHeight: 1, whiteSpace: 'nowrap',
        color: over && !onCard ? 'var(--danger-text)' : ink,
      }}
    >
      {short ? t('today.short') : formatMoney(left)}
    </span>
  );

  const spentBody = (<>
    {t('today.spent')} <span className="figures" data-testid="today-spent" style={{ color: ink, fontWeight: 500 }}>{formatMoney(spentToday)}</span>
    {!short && perDay > 0 && <span className="figures"> {fill(t('today.ofTotal'), { amount: formatMoney(perDay) })}</span>}
  </>);
  // A card purchase paid in a later period: apart, with its payment date (Root, option B).
  const cardNote = !noIncome && cardToday > 0 && (
    <p data-testid="today-card" className="figures" style={{ margin: 0, fontSize: 'var(--fs-13)', lineHeight: 1.4, color: soft }}>
      {cardText(t, cardToday, allowance.cardPayDate)}
    </p>
  );
  const spent = !noIncome && (
    <button
      type="button"
      data-testid="today-spent-button"
      aria-expanded={list}
      onClick={() => setList((v) => !v)}
      // 32 px tall on one line: .hit grows the touch area to 44 (the card line used to make it two lines).
      className="hit"
      style={look === 'b' ? {
        alignSelf: 'center', minHeight: 32, padding: '6px 14px', borderRadius: 999, border: 'none', background: 'var(--surface-sunken)',
        font: 'inherit', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', cursor: 'pointer',
      } : {
        alignSelf: 'flex-start', padding: '2px 0', minHeight: 32, border: 'none', background: 'none', font: 'inherit',
        fontSize: 'var(--fs-15)', color: soft, cursor: 'pointer', textAlign: 'left',
      }}
    >
      {spentBody}
    </button>
  );

  const itemList = list && (
    <ul data-testid="today-items" aria-label={t('today.spent')} style={{ listStyle: 'none', margin: 0, padding: 0, width: '100%', textAlign: 'left' }}>
      {items.length === 0 && <li style={{ fontSize: 'var(--fs-13)', color: soft, padding: '4px 0' }}>{t('today.nothing')}</li>}
      {items.map((tx) => (
        <li key={tx.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 'var(--fs-13)', padding: '6px 0', borderTop: `1px solid ${onCard ? 'color-mix(in srgb, var(--on-hero) 22%, transparent)' : 'var(--line)'}`, color: ink }}>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept}</span>
          <span className="figures" style={{ flex: 'none', fontWeight: 500 }}>{formatMoney(balanceAmount(tx))}</span>
        </li>
      ))}
    </ul>
  );

  const shortNote = short && (
    <p style={{ margin: 0, fontSize: 'var(--fs-12)', lineHeight: 1.4, color: soft }}>{fill(t('today.shortNote'), { period })}</p>
  );
  const ticks = bars.length > 1 && <DayTicks bars={bars} today={today} onCard={onCard} />;
  const tickLabels = bars.length > 1 && (
    <div aria-hidden style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 'var(--fs-12)', color: onCard ? 'color-mix(in srgb, var(--on-hero) 75%, transparent)' : 'var(--text-muted)' }}>
      <span>{dateLabel(bars[0]!.date, t, 'long')}</span>
      {/* Alone on its line, so it starts with a capital (copy rule). */}
      <span>{capitalize(daysLeftText(t, daysLeft))}</span>
      <span className="figures">{Number(bars[bars.length - 1]!.date.slice(8))}</span>
    </div>
  );

  if (look === 'c') {
    return (
      <section data-testid="today-allowance" data-tour="hoy" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <span style={{ display: 'block', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{weekdayLabel(today, language, true)}</span>
          <h1 style={{ margin: '2px 0 0', fontSize: 'var(--fs-34)', fontWeight: 600, letterSpacing: '-0.025em', lineHeight: 1.1 }}>{periodName}</h1>
        </div>
        {bars.length > 1 && <DayStrip bars={bars} today={today} picked={picked ?? today} onPick={onPick} />}
      </section>
    );
  }

  if (look === 'b') {
    return (
      <section data-testid="today-allowance" data-tour="hoy" aria-label={label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '16px 0 4px', textAlign: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-15)', color: over ? 'var(--danger-text)' : 'var(--text-muted)' }}>
          <span data-testid="today-label">{label}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 24, padding: '0 8px', borderRadius: 6, background: 'var(--surface)', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
            <span aria-hidden style={{ width: 6, height: 6, borderRadius: 2, background: 'var(--q10)' }} />
            {periodName}
          </span>
        </div>
        {figure}
        {spent}
        {cardNote}
        {itemList}
        {shortNote}
        {ticks}
        {tickLabels}
      </section>
    );
  }

  const box: CSSProperties = {
    background: 'linear-gradient(160deg, var(--hero-card), var(--hero-card-2))', color: 'var(--on-hero)', borderRadius: 'var(--radius-card)',
    padding: 20, display: 'flex', flexDirection: 'column', gap: 12,
  };
  return (
    <section data-testid="today-allowance" data-tour="hoy" aria-label={label} className="on-hero" style={box}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        {/* Over today: the label turns into a red pill, the one alert on the indigo card. */}
        <span data-testid="today-label" style={over ? {
          display: 'inline-flex', alignItems: 'center', height: 28, padding: '0 12px', borderRadius: 999,
          fontSize: 'var(--fs-13)', fontWeight: 500, background: 'var(--danger-fill)', color: 'var(--on-accent)',
        } : { fontSize: 'var(--fs-15)', color: soft }}>{label}</span>
        <span style={{
          flex: 'none', display: 'inline-flex', alignItems: 'center', height: 28, padding: '0 12px', borderRadius: 999, whiteSpace: 'nowrap',
          fontSize: 'var(--fs-13)', background: 'color-mix(in srgb, var(--on-hero) 14%, transparent)', color: 'var(--on-hero)',
        }}>{periodName}</span>
      </div>
      {figure}
      <div style={{ marginTop: -4, display: 'flex', flexDirection: 'column' }}>
        {spent}
        {cardNote}
        {itemList}
      </div>
      {shortNote}
      {ticks}
      {tickLabels}
    </section>
  );
}

/** "Con tarjeta hoy $ X · Se paga el 2 Ene": not taken from today, paid with its statement's period. */
function cardText(t: ReturnType<typeof useT>, amount: number, payDate: string | null): string {
  const card = fill(t('today.card'), { amount: formatMoney(amount) });
  return payDate ? `${card} · ${fill(t('today.cardPays'), { date: dateLabel(payDate, t) })}` : card;
}

/** Tarjeta and Al aire: one tick per day, today taller and amber, the days gone darker. */
function DayTicks({ bars, today, onCard }: { bars: Array<{ date: string; amount: number }>; today: string; onCard: boolean }) {
  return (
    <div aria-hidden data-testid="today-ticks" style={{
      display: 'grid', gridTemplateColumns: `repeat(${bars.length}, 1fr)`, gap: 4, alignItems: 'end', height: 22, width: '100%', marginTop: 8,
      color: onCard ? 'var(--on-hero)' : 'var(--text)',
    }}>
      {bars.map((b) => {
        const isToday = b.date === today;
        return (
          <span key={b.date} style={{
            display: 'block', height: isToday ? 22 : 12, borderRadius: 3,
            background: isToday ? 'var(--q25)' : 'currentColor', opacity: isToday ? 1 : b.date < today ? 0.55 : 0.18,
          }} />
        );
      })}
    </div>
  );
}

/** Grafito: the period's days as a strip; a dot where something went, today in amber, the picked day filled. */
function DayStrip({ bars, today, picked, onPick }: { bars: Array<{ date: string; amount: number }>; today: string; picked: string; onPick?: (date: string) => void }) {
  const t = useT();
  const { language } = useLanguage();
  const letters = t('today.weekLetters');
  return (
    <div data-testid="today-strip" role="group" aria-label={t('today.days')} style={{ display: 'flex', gap: 4, overflowX: 'auto', scrollbarWidth: 'none', margin: '0 -16px', padding: '4px 16px' }}>
      {bars.map((b) => {
        const d = new Date(`${b.date}T12:00:00`);
        const isToday = b.date === today;
        const sel = b.date === picked;
        const future = b.date > today;
        return (
          <button
            key={b.date}
            type="button"
            aria-pressed={sel}
            aria-label={weekdayLabel(b.date, language, true)}
            onClick={() => onPick?.(b.date)}
            style={{
              flex: 'none', width: 44, height: 72, borderRadius: 999, border: 'none', cursor: 'pointer', font: 'inherit',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4,
              background: sel ? 'var(--action)' : 'transparent', color: sel ? 'var(--on-action)' : future ? 'var(--text-muted)' : 'var(--text)',
            }}
          >
            <span style={{ fontSize: 'var(--fs-12)', color: sel ? 'inherit' : 'var(--text-muted)' }}>{letters[d.getDay()]}</span>
            <span className="figures" style={{ fontSize: 'var(--fs-17)', fontWeight: 500, color: sel ? 'inherit' : isToday ? 'var(--q25-text)' : 'inherit' }}>{d.getDate()}</span>
            <span style={{ width: 5, height: 5, borderRadius: 3, background: b.amount > 0 ? (sel ? 'currentColor' : 'var(--q10)') : 'transparent' }} />
          </button>
        );
      })}
    </div>
  );
}

/** Grafito's grouped card shows the figure in a row: the same pieces, laid out flat. */
export function HeroFigureRow({ allowance, noIncome, period, items }: { allowance: DailyAllowance; noIncome: boolean; period: string; items: Transaction[] }) {
  const t = useT();
  const [list, setList] = useState(false);
  const { perDay, spentToday, cardToday, short } = allowance;
  const { over, amount: left } = todayLeft(allowance);
  return (
    <div data-testid="today-allowance-row" style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
      <span data-testid="today-label" style={{ fontSize: 'var(--fs-13)', color: over ? 'var(--danger-text)' : 'var(--text-muted)' }}>{over ? t('today.over') : t('today.title')}</span>
      {noIncome ? (
        <span data-testid="today-no-income" style={{ fontSize: 'var(--fs-15)', lineHeight: 1.4 }}>{fill(t('today.noIncome'), { period })}</span>
      ) : (<>
        <span className="figures" data-testid="today-amount" style={{ fontSize: short ? 'var(--fs-17)' : 'var(--fs-22)', fontWeight: 500, color: over ? 'var(--danger-text)' : 'var(--text)' }}>
          {short ? t('today.short') : formatMoney(left)}
        </span>
        <button
          type="button"
          data-testid="today-spent-button"
          aria-expanded={list}
          onClick={() => setList((v) => !v)}
          style={{ alignSelf: 'flex-start', padding: 0, minHeight: 44, border: 'none', background: 'none', font: 'inherit', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', cursor: 'pointer', textAlign: 'left' }}
        >
          {t('today.spent')} <span className="figures" data-testid="today-spent" style={{ color: 'var(--text)' }}>{formatMoney(spentToday)}</span>
          {!short && perDay > 0 && <span className="figures"> {fill(t('today.ofTotal'), { amount: formatMoney(perDay) })}</span>}
        </button>
        {/* Grafito too says what went on the card today (audit 2026-12-11, FIN-6). */}
        {cardToday > 0 && <span className="figures" data-testid="today-card" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{cardText(t, cardToday, allowance.cardPayDate)}</span>}
        {list && (
          <ul data-testid="today-items" aria-label={t('today.spent')} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {items.length === 0 && <li style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', padding: '4px 0' }}>{t('today.nothing')}</li>}
            {items.map((tx) => (
              <li key={tx.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 'var(--fs-13)', padding: '6px 0', borderTop: '1px solid var(--line)' }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept}</span>
                <span className="figures" style={{ flex: 'none' }}>{formatMoney(balanceAmount(tx))}</span>
              </li>
            ))}
          </ul>
        )}
      </>)}
    </div>
  );
}
