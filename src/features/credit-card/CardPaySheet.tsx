import { useMemo, useState } from 'react';
import { useT } from '@/i18n/language';
import { Sheet } from '@/components/ui/Sheet';
import { formatMoney } from '@/domain/money/format';
import { fill } from '@/lib/dateLabels';
import { shortDay, shortRange } from '@/lib/formatShortDate';
import { onPickerKeys, onRadioKeys } from '@/components/ui/radioKeys';
import { addDays, parseISO, toISO } from '@/domain/dates';
import { calculatePeriod, normalizePayDays, type PayDays } from '@/domain/period/period';
import { moveTargets } from '@/domain/period/move';
import { periodGroupLabel } from '@/features/transactions/groupByPeriod';
import type { ISODate } from '@/domain/types';

/**
 * "Pago <tarjeta>" (Root's first-round design, B1, 2026-12-08): what the
 * statement is, when the bank charges it and "¿Lo pagas antes?" with the
 * days to pick from (today, each payday before it, another day on the
 * phone's own calendar, or the bank's day). "Pagarla el…" moves the whole
 * statement there (payOn); the bank's due date never changes.
 */
export function CardPaySheet({ cardName, amount, count, due, current, today, payDays, onMove, onPaid, onClose }: {
  cardName: string;
  /** What the statement still owes. */
  amount: number;
  count: number;
  /** The bank's due date (cyclePaymentDate). */
  due: ISODate;
  /** Where it's planned now: a day already picked, or the due date. */
  current: ISODate;
  today: ISODate;
  payDays: PayDays;
  onMove: (day: ISODate) => void;
  onPaid: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const payments = normalizePayDays(payDays);
  const nameOf = (d: ISODate) => { const p = calculatePeriod(d, payDays); return periodGroupLabel(payments, p.index, p.key); };
  /** With its range, so two "Quincena del 25" or two months never read alike (audit 2026-12-09, FE-3). */
  const fullName = (d: ISODate) => { const p = calculatePeriod(d, payDays); return `${nameOf(d)} (${shortRange(p.start, p.end)})`; };
  const min = today < due ? today : due;

  // Today, then each payday still before the bank's day.
  const options = useMemo(() => {
    const list: Array<{ day: ISODate; sub: string }> = [];
    if (today < due) list.push({ day: today, sub: `${nameOf(today)} · ${t('move.today')}` });
    for (const target of moveTargets(today, payDays, 4)) {
      if (target.now || target.day >= due) continue;
      list.push({ day: target.day, sub: `${nameOf(target.day)} · ${t('cardPay.onPayday')}` });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, due, payDays]);

  const [day, setDay] = useState<ISODate>(current);
  const isOther = day !== due && !options.some((o) => o.day === day);
  const from = calculatePeriod(due, payDays);
  const to = calculatePeriod(day, payDays);
  const remindOn = toISO(addDays(parseISO(day), -1));

  const radio = (on: boolean, title: string, sub: string, onPick: () => void, key: string) => (
    <button key={key} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={onPick} style={radioStyle(on)}>
      <span aria-hidden style={dot(on)} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 650, fontSize: 'var(--fs-15)' }}>{title}</span>
        <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 2 }}>{sub}</span>
      </span>
    </button>
  );

  const title = fill(t('transactions.dayCardPaid'), { card: cardName });
  return (
    <Sheet label={title} onClose={onClose}>
      <div data-testid="card-pay">
        <h2 style={{ margin: '0 0 4px', fontSize: 'var(--fs-17)', fontWeight: 700 }}>{title}</h2>
        <p className="figures" style={{ margin: '0 0 14px', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
          {formatMoney(amount)} · {count === 1 ? t('cardPay.purchasesOne') : fill(t('cardPay.purchasesN'), { n: count })} · {fill(t('cardPay.dueOn'), { date: shortDay(due) })}
        </p>
        <p style={{ margin: '0 2px 8px', fontSize: 'var(--fs-12)', fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
          {t('cardPay.early')}
        </p>
        <div role="radiogroup" aria-label={t('cardPay.early')} onKeyDown={onRadioKeys}>
          {options.map((o) => radio(day === o.day, fill(t('cardPay.on'), { date: shortDay(o.day) }), o.sub, () => setDay(o.day), o.day))}
          <label
            role="radio"
            aria-checked={isOther}
            aria-label={isOther ? fill(t('cardPay.on'), { date: shortDay(day) }) : t('move.otherDayLabel')}
            tabIndex={isOther ? 0 : -1}
            data-picker=""
            onKeyDown={onPickerKeys}
            style={{ ...radioStyle(isOther), position: 'relative' }}
          >
            <span aria-hidden style={dot(isOther)} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontWeight: 650, fontSize: 'var(--fs-15)' }}>{isOther ? fill(t('cardPay.on'), { date: shortDay(day) }) : t('move.otherDay')}</span>
              <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 2 }}>{isOther ? nameOf(day) : t('move.otherDayLabel')}</span>
            </span>
            {/* The phone's own calendar, over the row (never a picker of ours). */}
            <input
              type="date"
              data-testid="card-pay-date"
              aria-hidden
              tabIndex={-1}
              min={min}
              max={due}
              value={isOther ? day : ''}
              // Safari doesn't always keep to min/max (audit 2026-12-09, FE-5).
              onChange={(e) => { const v = e.target.value; if (v && v >= min && v <= due) setDay(v); }}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
            />
          </label>
          {radio(day === due, fill(t('cardPay.on'), { date: shortDay(due) }), t('move.asBank'), () => setDay(due), 'due')}
        </div>

        {day !== due && (
          <p data-testid="card-pay-impact" style={{ margin: '6px 0 0', padding: '10px 12px', borderRadius: 14, background: 'var(--surface-sunken)', fontSize: 'var(--fs-13)', lineHeight: 1.5, color: 'var(--text-muted)' }}>
            {to.key !== from.key && <>{fill(t('cardPay.impact'), { to: fullName(day), from: fullName(due) })}<br /></>}
            {remindOn >= today && fill(t('cardPay.remind'), { date: shortDay(remindOn) })}
          </p>
        )}

        <button
          type="button"
          data-testid="card-pay-move"
          disabled={day === current}
          onClick={() => onMove(day)}
          style={{
            width: '100%', minHeight: 50, marginTop: 14, borderRadius: 999, border: 'none', background: 'var(--action)', color: 'var(--on-action)',
            fontFamily: 'inherit', fontWeight: 650, fontSize: 'var(--text-md)', cursor: day === current ? 'default' : 'pointer', opacity: day === current ? 0.5 : 1,
          }}
        >
          {/* "Volver al…" only once it was moved (FE-4). */}
          {fill(t(day === due && current !== due ? 'cardPay.back' : 'cardPay.payOn'), { date: shortDay(day) })}
        </button>
        <button
          type="button"
          data-testid="card-pay-paid"
          onClick={onPaid}
          style={{ width: '100%', minHeight: 44, marginTop: 6, border: '1px solid var(--line-strong)', borderRadius: 999, background: 'none', color: 'var(--q10-text)', fontFamily: 'inherit', fontWeight: 600, fontSize: 'var(--text-md)', cursor: 'pointer' }}
        >
          {t('cardPay.paid')}
        </button>
      </div>
    </Sheet>
  );
}

function radioStyle(on: boolean): React.CSSProperties {
  return {
    display: 'flex', alignItems: 'center', gap: 11, width: '100%', minHeight: 54, padding: '8px 12px', marginBottom: 8,
    borderRadius: 14, border: `1.5px solid ${on ? 'var(--q10)' : 'var(--line-strong)'}`,
    background: on ? 'color-mix(in srgb, var(--q10) 10%, transparent)' : 'var(--surface)',
    color: 'var(--text)', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', boxSizing: 'border-box',
  };
}

function dot(on: boolean): React.CSSProperties {
  return { width: 20, height: 20, flex: 'none', borderRadius: 999, border: on ? '6px solid var(--q10)' : '1.6px solid var(--line-strong)', boxSizing: 'border-box' };
}
