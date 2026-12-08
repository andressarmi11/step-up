import { describe, expect, it } from 'vitest';
import { daysBetween, movedTo, moveTargets, paidEarly, statementRows } from './move';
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
    const rent = tx({ paymentMethodId: null, date: '2026-12-25', quincenaKey: '2026-12-2' });
    expect(movedTo(rent, '2026-12-20', NOW).quincenaKey).toBeNull();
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
