import { describe, expect, it } from 'vitest';
import { daysBetween, movedTo, moveTargets, paidEarly, samePayOn, statementRows } from './move';
import { resolveChargePeriod, resolveRecordPeriod } from './resolve';
import { chargeDate } from './chargeDate';
import { CARD_PAYMENT_PREFIX, type Transaction } from '../types';

const NOW = '2026-12-08T00:00:00.000Z';
const tx = (o: Partial<Transaction>): Transaction => ({
  id: 'x', type: 'expense', concept: 'c', amount: 100, date: '2026-11-16', categoryId: null,
  paymentMethodId: 'mc', status: 'pending', quincenaKey: null, createdAt: NOW, updatedAt: NOW, ...o,
});
// Mastercard Black: bought 16 Nov, the bank charges it on 2 Ene.
const ps = tx({ id: 'ps', cycleCutoffDate: '2026-12-15', cyclePaymentDate: '2027-01-02' });

describe('movedTo', () => {
  it('moves the money, not the purchase nor the statement', () => {
    const m = movedTo(ps, '2026-12-20', NOW);
    expect(m.payOn).toBe('2026-12-20');
    expect(chargeDate(m)).toBe('2026-12-20');
    expect(resolveChargePeriod(m, [10, 25])).toBe(resolveChargePeriod(tx({ date: '2026-12-20' }), [10, 25]));
    expect(m.date).toBe('2026-11-16');
    expect(m.cyclePaymentDate).toBe('2027-01-02');
    expect(resolveRecordPeriod(m, [10, 25])).toBe(resolveRecordPeriod(ps, [10, 25]));
  });

  it('back on its own day clears the move', () => {
    expect(movedTo(movedTo(ps, '2026-12-20', NOW), '2027-01-02', NOW).payOn).toBeNull();
  });

  it('a hand-pinned period gives way to the new day', () => {
    const rent = tx({ paymentMethodId: null, date: '2026-12-25', quincenaKey: '2026-12-Q2' });
    expect(resolveChargePeriod(movedTo(rent, '2027-01-12', NOW), [10, 25])).toBe('2027-01-Q1');
  });

  it('there and back keeps the period a repeat was pinned to (audit 2026-12-09, FIN-6)', () => {
    // The rent of the 25th paid on the 23rd counts in the period of the 25th.
    const rent = tx({ paymentMethodId: null, date: '2026-11-23', quincenaKey: '2026-11-Q2', recurringRuleId: 'r' });
    const away = movedTo(rent, '2026-12-10', NOW);
    expect(resolveChargePeriod(away, [10, 25])).toBe('2026-12-Q1');
    const back = movedTo(away, '2026-11-23', NOW);
    expect(back.payOn).toBeNull();
    expect(back.quincenaKey).toBe('2026-11-Q2');
    expect(resolveChargePeriod(back, [10, 25])).toBe('2026-11-Q2');
  });
});

describe('statementRows and paidEarly', () => {
  const am = tx({ id: 'am', cyclePaymentDate: '2027-01-02' });
  const other = tx({ id: 'other', cyclePaymentDate: '2026-12-02' });
  const gone = tx({ id: 'gone', cyclePaymentDate: '2027-01-02', status: 'cancelled' });
  const pay = tx({ id: `${CARD_PAYMENT_PREFIX}mc:2027-01-02:1`, paymentMethodId: 'mc', cyclePaymentDate: '2027-01-02' });

  it('takes only that statement, without cancelled rows or its payment', () => {
    expect(statementRows('mc', '2027-01-02', [ps, am, other, gone, pay]).map((t) => t.id)).toEqual(['ps', 'am']);
  });

  it('paying on 10 Dic moves what was due later to that day', () => {
    const early = movedTo(am, '2026-12-05', NOW);
    const out = paidEarly([ps, early], '2026-12-10', NOW);
    expect(out.map((t) => [t.id, t.payOn])).toEqual([['ps', '2026-12-10']]);
  });
});

describe('moveTargets', () => {
  it('the running quincena lands today, the next ones on their first day', () => {
    const [a, b, c] = moveTargets('2026-12-07', [10, 25]);
    expect(a).toMatchObject({ day: '2026-12-07', now: true });
    expect(b!.day).toBe('2026-12-10');
    expect(c!.day).toBe('2026-12-25');
  });
});

it('daysBetween includes both ends', () => {
  expect(daysBetween('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
});

describe('samePayOn (audit 2026-12-09, FIN-10)', () => {
  it('one purchase moved alone does not stamp the statement', () => {
    const a = tx({ id: 'a', payOn: '2026-12-20' });
    const b = tx({ id: 'b' });
    expect(samePayOn([a, b])).toBeUndefined();
    expect(samePayOn([a, { ...b, payOn: '2026-12-20' }])).toBe('2026-12-20');
    expect(samePayOn([])).toBeUndefined();
  });
});

describe('moving keeps the money as it was (audit 2026-12-09, QA-2)', () => {
  it('a dollar row moved keeps its amount in pesos and its date', () => {
    const usd = tx({ paymentMethodId: null, currency: 'USD', originalAmount: 15, fxRate: 4_000, amount: 60_000, recurringRuleId: 'r', date: '2026-12-10' });
    const m = movedTo(usd, '2026-12-26', NOW);
    expect(m).toMatchObject({ amount: 60_000, originalAmount: 15, fxRate: 4_000, date: '2026-12-10', payOn: '2026-12-26' });
  });
});
