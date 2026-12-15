import { describe, expect, it } from 'vitest';
import { goalPace, paysUntil } from './goalPace';

describe('paysUntil', () => {
  it('counts the pay days left, today included when it is one', () => {
    // Paid the 10th and the 25th: 25 dic, 10 ene, 25 ene, 10 feb.
    expect(paysUntil('2026-12-15', '2027-02-10', [10, 25])).toBe(4);
    expect(paysUntil('2026-12-25', '2027-01-09', [10, 25])).toBe(1);
    expect(paysUntil('2026-12-15', '2026-12-20', [10, 25])).toBe(0);
  });

  it('works once a month', () => {
    expect(paysUntil('2026-12-15', '2027-06-30', [30])).toBe(7);
  });

  it('is 0 for a date already gone', () => {
    expect(paysUntil('2026-12-15', '2026-12-01', [10, 25])).toBe(0);
  });
});

describe('goalPace', () => {
  it('splits what is missing over the pays left, up to the thousand', () => {
    expect(goalPace(3_000_000, 1_000_000, '2027-02-10', '2026-12-15', [10, 25])).toEqual({ kind: 'pace', perPay: 500_000, pays: 4, missing: 2_000_000 });
    expect(goalPace(1_000_000, 0, '2027-01-25', '2026-12-15', [10, 25])).toEqual({ kind: 'pace', perPay: 334_000, pays: 3, missing: 1_000_000 });
  });

  it('says reached, or late when the date passed', () => {
    expect(goalPace(100, 150, '2027-01-01', '2026-12-15', [10, 25])).toEqual({ kind: 'reached' });
    expect(goalPace(100, 50, '2026-12-01', '2026-12-15', [10, 25])).toEqual({ kind: 'late', missing: 50 });
  });

  it('does not round other currencies to the thousand', () => {
    expect(goalPace(1000, 0, '2027-01-25', '2026-12-15', [10, 25], 'USD')).toMatchObject({ perPay: 334 });
  });
});

describe('goalPace on Llegó tu pago', () => {
  it('counts the pay being split, a day after it came', () => {
    // Salary of the 10th split on the 15th: 10 dic, 25 dic, 10 ene, 25 ene, 10 feb.
    expect(goalPace(3_000_000, 0, '2027-02-10', '2026-12-15', [10, 25], 'COP', true)).toMatchObject({ perPay: 600_000, pays: 5 });
    expect(goalPace(3_000_000, 0, '2026-12-01', '2026-12-15', [10, 25], 'COP', true)).toEqual({ kind: 'late', missing: 3_000_000 });
  });
});
