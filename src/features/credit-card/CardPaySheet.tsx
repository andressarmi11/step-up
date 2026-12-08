import { useMemo, useRef, useState } from 'react';
import { useT } from '@/i18n/language';
import { Sheet } from '@/components/ui/Sheet';
import { formatMoney } from '@/domain/money/format';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';
import { calculatePeriod, normalizePayDays, type PayDays } from '@/domain/period/period';
import { daysBetween } from '@/domain/period/move';
import { periodGroupLabel } from '@/features/transactions/groupByPeriod';
import type { ISODate } from '@/domain/types';

const BAND = ['var(--q10)', 'var(--q25)'] as const;

/**
 * "Pago de tarjeta" (Root, 2026-12-08, "Tarjeta + menú de cristal"): the
 * statement drawn as the card in the wallet, and a ruler of days painted
 * by quincena to slide to the day you'll pay it. The ruler is a native
 * range input (keyboard and screen reader work); the date also opens the
 * phone's own calendar. "Pagarla el…" moves the whole statement there
 * (payOn); the bank's due date never changes.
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
  const first = today < due ? today : due;
  const days = useMemo(() => daysBetween(first, due), [first, due]);
  const [day, setDay] = useState<ISODate>(days.includes(current) ? current : due);
  const dateRef = useRef<HTMLInputElement>(null);
  const payments = normalizePayDays(payDays);
  const periodOf = (d: ISODate) => calculatePeriod(d, payDays);
  const period = periodOf(day);
  const periodName = periodGroupLabel(payments, period.index, period.key);
  const index = Math.max(0, days.indexOf(day));
  const pct = (i: number) => (days.length > 1 ? (i / (days.length - 1)) * 100 : 0);

  // The ruler's track: one colour per pay period, as the list paints them.
  const track = useMemo(() => {
    const stops: string[] = [];
    let start = 0;
    for (let i = 1; i <= days.length; i++) {
      const prev = periodOf(days[i - 1]!);
      if (i < days.length && periodOf(days[i]!).key === prev.key) continue;
      const color = `color-mix(in srgb, ${BAND[(prev.index - 1) % BAND.length]} 55%, transparent)`;
      stops.push(`${color} ${pct(start)}%`, `${color} ${pct(i - 1)}%`);
      start = i;
    }
    return `linear-gradient(90deg, ${stops.join(', ')})`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, payDays]);

  // Labels under the ruler: today, each period's first day and the due date.
  // A label too close to the one before it (today on the 7th, a quincena on the 10th) is left out.
  const marks = days
    .map((d, i) => ({ d, i }))
    .filter(({ d, i }) => i === 0 || i === days.length - 1 || periodOf(d).start === d)
    .filter((m, k, all) => k === 0 || m.i === days.length - 1 ? true : pct(m.i) - pct(all[k - 1]!.i) >= 14 && pct(days.length - 1) - pct(m.i) >= 14);

  const weekday = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' });
  const moved = day !== current;

  return (
    <Sheet label={t('cardPay.title')} onClose={onClose}>
      <div data-testid="card-pay" style={{ display: 'grid', gap: 14 }}>
        <div
          style={{
            position: 'relative', borderRadius: 20, padding: '16px 18px', minHeight: 150, color: 'white',
            background: 'linear-gradient(140deg, #3a3a40 0%, #141416 55%, #000 100%)', boxShadow: '0 14px 30px rgba(0,0,0,.35)',
          }}
        >
          <span style={{ display: 'block', fontSize: 'var(--fs-13)', fontWeight: 600, opacity: 0.8 }}>
            {cardName} · {count === 1 ? t('cardPay.purchasesOne') : fill(t('cardPay.purchasesN'), { n: count })}
          </span>
          <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-34)', fontWeight: 800, letterSpacing: '-.02em', marginTop: 18 }}>
            {formatMoney(amount)}
          </span>
          <span style={{ display: 'block', fontSize: 'var(--fs-13)', opacity: 0.75, marginTop: 2 }}>{fill(t('cardPay.dueOn'), { date: shortDay(due) })}</span>
          <span aria-hidden style={{ position: 'absolute', right: 16, bottom: 16, width: 44, height: 28, background: 'radial-gradient(circle at 32% 50%, #eb001b 48%, transparent 49%), radial-gradient(circle at 68% 50%, #f79e1b 48%, transparent 49%)' }} />
        </div>

        <div style={{ textAlign: 'center' }}>
          <span style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>{t('cardPay.payOnLabel')}</span>
          <button
            type="button"
            data-testid="card-pay-date"
            aria-label={t('cardPay.otherDay')}
            onClick={() => dateRef.current?.showPicker?.() ?? dateRef.current?.click()}
            style={{ border: 'none', background: 'none', color: 'var(--text)', fontFamily: 'inherit', fontSize: 'var(--fs-22)', fontWeight: 800, cursor: 'pointer', padding: '2px 8px' }}
          >
            {weekday.charAt(0).toUpperCase() + weekday.slice(1)} {shortDay(day)}
          </button>
          <span data-testid="card-pay-period" style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: 650, color: `var(--${period.index % 2 === 1 ? 'q10' : 'q25'}-text)` }}>
            {fill(t(payments.length > 1 ? 'cardPay.fromQuincena' : 'cardPay.fromMonth'), { period: periodName })}
          </span>
          <input
            ref={dateRef}
            type="date"
            min={first}
            max={due}
            value={day}
            aria-hidden
            tabIndex={-1}
            onChange={(e) => { if (e.target.value && days.includes(e.target.value)) setDay(e.target.value); }}
            style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
          />
        </div>

        <div style={{ position: 'relative', padding: '0 6px 22px' }}>
          <input
            type="range"
            className="card-pay-ruler"
            data-testid="card-pay-ruler"
            aria-label={t('cardPay.ruler')}
            aria-valuetext={shortDay(day)}
            min={0}
            max={Math.max(0, days.length - 1)}
            step={1}
            value={index}
            onChange={(e) => setDay(days[Number(e.target.value)] ?? due)}
            style={{ width: '100%', margin: 0, ['--track' as string]: track }}
          />
          {marks.map(({ d, i }) => (
            <span
              key={d}
              aria-hidden
              style={{
                position: 'absolute', top: 30, left: `calc(6px + (100% - 12px) * ${pct(i) / 100})`,
                transform: i === 0 ? 'none' : i === days.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
                fontSize: 'var(--fs-12)', color: d === due ? 'var(--q25-text)' : 'var(--text-muted)', whiteSpace: 'nowrap',
              }}
            >
              {i === 0 && d === today ? t('move.today') : shortDay(d)}
            </span>
          ))}
        </div>

        <button
          type="button"
          data-testid="card-pay-move"
          disabled={!moved}
          onClick={() => onMove(day)}
          style={{
            minHeight: 50, borderRadius: 999, border: 'none', background: 'var(--q10)', color: 'var(--on-accent)',
            fontFamily: 'inherit', fontWeight: 650, fontSize: 'var(--text-md)', cursor: moved ? 'pointer' : 'default', opacity: moved ? 1 : 0.5,
          }}
        >
          {fill(t(day === due ? 'cardPay.back' : 'cardPay.payOn'), { date: shortDay(day) })}
        </button>
        <button
          type="button"
          data-testid="card-pay-paid"
          onClick={onPaid}
          style={{ minHeight: 44, border: 'none', background: 'none', color: 'var(--q10-text)', fontFamily: 'inherit', fontWeight: 600, fontSize: 'var(--text-md)', cursor: 'pointer' }}
        >
          {t('cardPay.paid')}
        </button>
      </div>
    </Sheet>
  );
}
