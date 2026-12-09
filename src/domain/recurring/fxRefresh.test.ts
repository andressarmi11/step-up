import { describe, expect, it } from 'vitest';
import { atDayRate, needsDayRate, type FxCopy } from './fxRefresh';

const GEN = '1970-01-01T00:00:00.000Z';
// US$15 created with the dollar at 4.400.
const copy: FxCopy = {
  date: '2026-11-10', status: 'pending', recurringRuleId: 'r1', currency: 'USD',
  originalAmount: 15, fxRate: 4_400, amount: 66_000, updatedAt: GEN,
};

describe('dollar copies take the rate of their day (FIN-8)', () => {
  it('a copy whose day came takes that day\'s rate', () => {
    expect(needsDayRate(copy, '2026-11-16', GEN)).toBe(true);
    expect(atDayRate(copy, 3_900)).toEqual({ amount: 58_500, fxRate: 3_900 });
  });
  it('the same rate changes nothing', () => {
    expect(atDayRate(copy, 4_400)).toBeNull();
    expect(atDayRate(copy, undefined)).toBeNull();
    expect(atDayRate(copy, 0)).toBeNull();
  });
  it('future, paid, edited or peso copies stay as they are', () => {
    expect(needsDayRate({ ...copy, date: '2026-12-10' }, '2026-11-16', GEN)).toBe(false);
    expect(needsDayRate({ ...copy, status: 'paid' }, '2026-11-16', GEN)).toBe(false);
    expect(needsDayRate({ ...copy, updatedAt: '2026-11-11T10:00:00.000Z' }, '2026-11-16', GEN)).toBe(false);
    expect(needsDayRate({ ...copy, currency: undefined }, '2026-11-16', GEN)).toBe(false);
    expect(needsDayRate({ ...copy, recurringRuleId: undefined }, '2026-11-16', GEN)).toBe(false);
  });
});

describe('a moved dollar copy keeps following the rate (audit 2026-12-09, FIN-12)', () => {
  it('moving touches the copy but is not an edit of its amount', () => {
    expect(needsDayRate({ ...copy, updatedAt: '2026-11-11T10:00:00.000Z', payOn: '2026-11-25' }, '2026-11-16', GEN)).toBe(true);
  });
});
