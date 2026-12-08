import { useMemo, useState } from 'react';
import { useT } from '@/i18n/language';
import { Sheet } from '@/components/ui/Sheet';
import { SheetSave } from '@/components/ui/SheetHeader';
import { formatMoney } from '@/domain/money/format';
import { fill } from '@/lib/dateLabels';
import { shortDay, shortRange } from '@/lib/formatShortDate';
import { calculatePeriod, normalizePayDays, type PayDays, type Period } from '@/domain/period/period';
import { chargeDate } from '@/domain/period/chargeDate';
import { moveTargets, naturalDate } from '@/domain/period/move';
import type { ISODate, Transaction } from '@/domain/types';
import { periodGroupLabel } from './groupByPeriod';

export type MoveScope = 'one' | 'all';

interface Option {
  period: Period;
  day: ISODate;
  sub: string;
}

/**
 * "¿Cuándo sale la plata?" (Root's first-round design, 2026-12-08): the
 * quincenas as a list to pick from ("Otro día…" opens the phone's own
 * calendar), "¿Qué mueves?" for a card purchase (only it, or the whole
 * payment), and what changes before confirming.
 */
export function MoveSheet({ rows, statement, today, payDays, onConfirm, onClose }: {
  /** What's being moved: one movement, or a selection. */
  rows: readonly Transaction[];
  /** A card purchase: its whole statement, offered as "Todo el pago del…". */
  statement?: { due: ISODate; rows: readonly Transaction[] };
  today: ISODate;
  payDays: PayDays;
  onConfirm: (day: ISODate, scope: MoveScope) => void;
  onClose: () => void;
}) {
  const t = useT();
  const payments = normalizePayDays(payDays);
  const first = rows[0]!;
  const natural = naturalDate(first);
  const nameOf = (p: Period) => periodGroupLabel(payments, p.index, p.key);

  const options = useMemo<Option[]>(() => {
    const list: Option[] = moveTargets(today, payDays).map((target) => ({
      period: target.period, day: target.day,
      sub: shortRange(target.period.start, target.period.end) + (target.now ? ` · ${t('move.now')}` : ''),
    }));
    // Its own day stays offered ("Como dice el banco" for a card).
    const own = calculatePeriod(natural, payDays);
    const asIs = statement ? t('move.asBank') : t('move.asIs');
    const at = list.findIndex((o) => o.period.key === own.key);
    if (at >= 0) list[at] = { ...list[at]!, day: natural, sub: `${shortDay(natural)} · ${asIs}` };
    else if (natural >= today) list.push({ period: own, day: natural, sub: `${shortDay(natural)} · ${asIs}` });
    return list;
  }, [today, payDays, natural, statement, t]);

  const fromPeriod = calculatePeriod(chargeDate(first), payDays);
  const [day, setDay] = useState<ISODate>(() => options.find((o) => o.period.key === fromPeriod.key)?.day ?? chargeDate(first));
  const [scope, setScope] = useState<MoveScope>(statement ? 'all' : 'one');
  const toPeriod = calculatePeriod(day, payDays);
  const moved = scope === 'all' && statement ? statement.rows : rows;
  const amount = moved.reduce((a, r) => a + (r.type === 'income' ? -r.amount : r.amount), 0);
  const changes = toPeriod.key !== fromPeriod.key || day !== chargeDate(first);
  const isOther = !options.some((o) => o.day === day);

  const radio = (on: boolean, title: string, sub: string, onPick: () => void, key: string, right?: string) => (
    <button
      key={key}
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      style={{
        display: 'flex', alignItems: 'center', gap: 11, width: '100%', minHeight: 54, padding: '8px 12px', marginBottom: 8,
        borderRadius: 14, border: `1.5px solid ${on ? 'var(--q10)' : 'var(--line-strong)'}`,
        background: on ? 'color-mix(in srgb, var(--q10) 10%, transparent)' : 'var(--surface)',
        color: 'var(--text)', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
      }}
    >
      <span aria-hidden style={{ width: 20, height: 20, flex: 'none', borderRadius: 999, border: on ? '6px solid var(--q10)' : '1.6px solid var(--line-strong)' }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 650, fontSize: 'var(--fs-15)' }}>{title}</span>
        {sub && <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 2 }}>{sub}</span>}
      </span>
      {right && <span className="figures" style={{ fontWeight: 700, fontSize: 'var(--fs-15)', whiteSpace: 'nowrap' }}>{right}</span>}
    </button>
  );

  return (
    <Sheet label={t('move.sheetTitle')} onClose={onClose}>
      <div data-testid="move-sheet">
        <h2 style={{ margin: '0 0 4px', fontSize: 'var(--fs-17)' }}>{t('move.sheetTitle')}</h2>
        <p style={{ margin: '0 0 14px', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.4 }}>
          {statement ? fill(t('move.sheetBankHint'), { date: shortDay(statement.due) }) : t('move.sheetHint')}
        </p>
        <div role="radiogroup" aria-label={t('move.sheetTitle')}>
          {options.map((o) => radio(o.day === day, nameOf(o.period), o.sub, () => setDay(o.day), o.period.key))}
          <label
            style={{
              position: 'relative', display: 'flex', alignItems: 'center', gap: 11, minHeight: 54, padding: '8px 12px', marginBottom: 8,
              borderRadius: 14, border: `1.5px solid ${isOther ? 'var(--q10)' : 'var(--line-strong)'}`,
              background: isOther ? 'color-mix(in srgb, var(--q10) 10%, transparent)' : 'var(--surface)', cursor: 'pointer',
            }}
          >
            <span aria-hidden style={{ width: 20, height: 20, flex: 'none', borderRadius: 999, border: isOther ? '6px solid var(--q10)' : '1.6px solid var(--line-strong)' }} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontWeight: 650, fontSize: 'var(--fs-15)' }}>{isOther ? shortDay(day) : t('move.otherDay')}</span>
              <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 2 }}>
                {isOther ? nameOf(toPeriod) : t('move.otherDayLabel')}
              </span>
            </span>
            {/* The phone's own calendar, over the row (never a picker of ours). */}
            <input
              type="date"
              data-testid="move-date"
              aria-label={t('move.otherDayLabel')}
              min={today}
              value={isOther ? day : ''}
              onChange={(e) => { if (e.target.value) setDay(e.target.value); }}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
            />
          </label>
        </div>

        {statement && statement.rows.length > 1 && (
          <>
            <p style={{ margin: '10px 2px 8px', fontSize: 'var(--fs-12)', fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
              {t('move.whatMoves')}
            </p>
            <div role="radiogroup" aria-label={t('move.whatMoves')}>
              {radio(scope === 'one', fill(t('move.onlyOne'), { concept: first.concept }), '', () => setScope('one'), 'one', formatMoney(first.amount))}
              {radio(scope === 'all', fill(t('move.wholePayment'), { date: shortDay(statement.due) }),
                fill(t('cardPay.purchasesN'), { n: statement.rows.filter((r) => r.type === 'expense').length }), () => setScope('all'), 'all', formatMoney(statement.rows.reduce((a, r) => a + (r.type === 'income' ? -r.amount : r.amount), 0)))}
            </div>
          </>
        )}

        {changes && amount !== 0 && (
          <p data-testid="move-impact" style={{ margin: '6px 0 0', padding: '10px 12px', borderRadius: 14, background: 'var(--surface-sunken)', fontSize: 'var(--fs-13)', lineHeight: 1.5, color: 'var(--text-muted)' }}>
            {toPeriod.key !== fromPeriod.key && <>
              <b style={{ color: 'var(--text)' }}>{fill(t(amount > 0 ? 'move.impactOut' : 'move.impactIn'), { period: `${nameOf(toPeriod)} (${shortRange(toPeriod.start, toPeriod.end)})`, amount: formatMoney(Math.abs(amount)) })}</b><br />
              <b style={{ color: 'var(--text)' }}>{fill(t(amount > 0 ? 'move.impactIn' : 'move.impactOut'), { period: `${nameOf(fromPeriod)} (${shortRange(fromPeriod.start, fromPeriod.end)})`, amount: formatMoney(Math.abs(amount)) })}</b><br />
            </>}
            {t('move.budgetsSame')}
          </p>
        )}

        <SheetSave onClick={() => onConfirm(day, scope)} disabled={!changes}>{t('move.confirm')}</SheetSave>
      </div>
    </Sheet>
  );
}
