import { describe, expect, it } from 'vitest';
import { calculatePeriod, earlyPayPeriod, periodsOfMonth, rangeFromKey, withShift } from './period';
import { keepScheduledPeriod, resolveChargePeriod, resolveRecordPeriod } from './resolve';
import type { Transaction } from '../types';

describe('pay day on a weekend or holiday (Root, 2026-10-26)', () => {
  const before = withShift([10, 25], 'before');

  it('the periods never move: the 23rd and 24th stay in the period of the 10th', () => {
    expect(calculatePeriod('2026-10-23', before)).toEqual({ key: '2026-10-Q1', start: '2026-10-10', end: '2026-10-24', index: 1 });
    expect(rangeFromKey('2026-10-Q2', before)).toEqual({ key: '2026-10-Q2', start: '2026-10-25', end: '2026-11-09', index: 2 });
    expect(rangeFromKey('2026-10-Q2', withShift([10, 25], 'after')).start).toBe('2026-10-25');
  });

  it('paid on the 25th, a Sunday: a pay on Friday the 23rd or Saturday the 24th belongs to the 25th', () => {
    expect(earlyPayPeriod('2026-10-23', before)).toBe('2026-10-Q2');
    expect(earlyPayPeriod('2026-10-24', before)).toBe('2026-10-Q2');
    expect(earlyPayPeriod('2026-10-22', before)).toBeNull();
    expect(earlyPayPeriod('2026-10-23', [10, 25])).toBeNull();
    expect(earlyPayPeriod('2026-10-23', withShift([10, 25], 'after'))).toBeNull();
  });

  it('Christmas on a Friday: the 25th is paid on the 24th', () => {
    expect(earlyPayPeriod('2026-12-24', before)).toBe('2026-12-Q2');
    expect(earlyPayPeriod('2026-12-23', before)).toBeNull();
  });

  it('monthly pay too: paid on the 30th, 30 May 2026 is a Saturday', () => {
    const monthly = withShift([30], 'before');
    expect(earlyPayPeriod('2026-05-29', monthly)).toBe('2026-05-Q1');
    expect(calculatePeriod('2026-05-29', monthly).key).toBe('2026-04-Q1');
    // 1 Jan is a holiday: the pay of the 1st arrives on 31 Dec.
    expect(earlyPayPeriod('2026-12-31', withShift([1], 'before'))).toBe('2027-01-Q1');
  });

  it('only a scheduled income moves; spending and one-off income stay on their date', () => {
    const tx = (over: Partial<Transaction>): Transaction => ({
      id: 'x', type: 'income', concept: 'Salario', amount: 1, date: '2026-10-23', categoryId: null,
      paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '', ...over,
    } as Transaction);
    expect(resolveRecordPeriod(tx({ recurringRuleId: 'r' }), before)).toBe('2026-10-Q2');
    expect(resolveChargePeriod(tx({ recurringRuleId: 'r' }), before)).toBe('2026-10-Q2');
    expect(resolveChargePeriod(tx({}), before)).toBe('2026-10-Q1');
    expect(resolveChargePeriod(tx({ type: 'expense', recurringRuleId: 'r' }), before)).toBe('2026-10-Q1');
    expect(resolveChargePeriod(tx({ recurringRuleId: 'r', quincenaKey: '2026-10-Q1' }), before)).toBe('2026-10-Q1');
  });

  it('every day belongs to exactly one period, with no gaps, for a whole year', () => {
    for (const days of [[10, 25], [15, 30], [30], [1], [29, 30]]) {
      for (const shift of ['same', 'before', 'after'] as const) {
        const pd = withShift(days, shift);
        let d = new Date(Date.UTC(2026, 0, 1));
        let last = calculatePeriod('2026-01-01', pd);
        for (let i = 0; i < 420; i++) {
          d = new Date(d.getTime() + 86_400_000);
          const iso = d.toISOString().slice(0, 10);
          const p = calculatePeriod(iso, pd);
          expect(p.start <= iso && iso <= p.end).toBe(true);
          if (p.key !== last.key) expect(p.start).toBe(iso);
          expect(rangeFromKey(p.key, pd)).toEqual(p);
          last = p;
        }
      }
    }
  });

  it('29 and 30 in February no longer leave a period with no days (audit A4)', () => {
    const [q1, q2] = periodsOfMonth(2027, 2, [29, 30]).map((k) => rangeFromKey(k, [29, 30]));
    expect(q1).toEqual({ key: '2027-02-Q1', start: '2027-02-28', end: '2027-02-28', index: 1 });
    expect(q2).toEqual({ key: '2027-02-Q2', start: '2027-03-01', end: '2027-03-28', index: 2 });
  });

  it('a repeat moved to another day keeps its scheduled period', () => {
    const rent = {
      id: 'r:2026-10', type: 'expense', concept: 'Arriendo', amount: 1, date: '2026-10-25', categoryId: null,
      paymentMethodId: null, status: 'pending', quincenaKey: null, createdAt: '', updatedAt: '', recurringRuleId: 'r', periodKey: '2026-10',
    } as Transaction;
    expect(keepScheduledPeriod(rent, { ...rent, date: '2026-10-23', status: 'paid' }, [10, 25]).quincenaKey).toBe('2026-10-Q2');
    expect(keepScheduledPeriod(rent, { ...rent, date: '2026-10-28' }, [10, 25]).quincenaKey).toBeNull();
    const oneOff = { ...rent, recurringRuleId: undefined };
    expect(keepScheduledPeriod(oneOff, { ...oneOff, date: '2026-10-23' }, [10, 25]).quincenaKey).toBeNull();
  });
});
