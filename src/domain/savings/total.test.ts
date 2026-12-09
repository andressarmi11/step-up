import { describe, expect, it } from 'vitest';
import { SAVINGS_CATEGORY_ID } from '../types';
import { savingsChange, savingsDelta, savingsPlannedChange, savingsPlannedTotal, savingsTotal } from './total';

const row = (amount: number, date: string, extra: Partial<Parameters<typeof savingsDelta>[0]> = {}) => ({
  type: 'expense' as const, amount, date, status: 'paid' as const, categoryId: 'cat-ahorro', ...extra,
});

describe('Mis ahorros', () => {
  it('40 M already saved plus 3 M set aside this month is 43 M', () => {
    expect(savingsTotal([row(3_000_000, '2026-10-12')], 40_000_000, '2026-10-15')).toBe(43_000_000);
  });

  it('taking out lowers it; a future date and a cancelled row do not count', () => {
    const rows = [
      row(3_000_000, '2026-10-01'),
      row(500_000, '2026-10-10', { savingsOut: true }),
      row(1_000_000, '2026-10-20'),
      row(9_000_000, '2026-10-02', { status: 'cancelled' }),
    ];
    expect(savingsTotal(rows, 0, '2026-10-15')).toBe(2_500_000);
  });

  it('only the Ahorro category and only expenses move it', () => {
    expect(savingsDelta(row(100, '2026-10-01', { categoryId: 'cat-hogar' }))).toBe(0);
    expect(savingsDelta(row(100, '2026-10-01', { type: 'income' }))).toBe(0);
  });

  it('the change of a month stops at today', () => {
    const rows = [row(200, '2026-09-30'), row(300, '2026-10-05'), row(50, '2026-10-06', { savingsOut: true }), row(999, '2026-10-30')];
    expect(savingsChange(rows, '2026-10-01', '2026-10-31', '2026-10-15')).toBe(250);
  });
});

describe('savingsPlannedTotal / savingsPlannedChange (a month still to come)', () => {
  const rows = [
    { type: 'expense' as const, amount: 100, date: '2026-10-05', status: 'paid' as const, categoryId: SAVINGS_CATEGORY_ID },
    { type: 'expense' as const, amount: 5000, date: '2026-12-10', status: 'pending' as const, categoryId: SAVINGS_CATEGORY_ID },
    { type: 'expense' as const, amount: 300, date: '2026-12-12', status: 'cancelled' as const, categoryId: SAVINGS_CATEGORY_ID },
    { type: 'expense' as const, amount: 50, date: '2027-01-05', status: 'pending' as const, categoryId: SAVINGS_CATEGORY_ID },
  ];
  it('counts what is planned up to the end of that month, not after, never cancelled', () => {
    expect(savingsPlannedTotal(rows, 10, '2026-12-24')).toBe(5110);
  });
  it('the month change includes its future rows', () => {
    expect(savingsPlannedChange(rows, '2026-12-10', '2026-12-24')).toBe(5000);
  });
});

describe('an expense a pocket paid (VIAJES.md)', () => {
  it('lowers Mis ahorros by what the pocket paid, never more than the expense', () => {
    const paid = { type: 'expense' as const, amount: 100, date: '2026-10-01', status: 'paid' as const, categoryId: 'cat-hogar', fundedAmount: 60 };
    expect(savingsDelta(paid)).toBe(-60);
    expect(savingsDelta({ ...paid, fundedAmount: 500 })).toBe(-100);
    expect(savingsDelta({ ...paid, status: 'cancelled' })).toBe(0);
  });
});

describe('Mis ahorros follows "Sale la plata" (audit 2026-12-09, FIN-12)', () => {
  it('an Ingresar moved to a later day counts on that day', () => {
    const moved = row(100, '2026-12-05', { categoryId: SAVINGS_CATEGORY_ID, payOn: '2026-12-20' });
    expect(savingsTotal([moved], 0, '2026-12-10')).toBe(0);
    expect(savingsTotal([moved], 0, '2026-12-20')).toBe(100);
    expect(savingsChange([moved], '2026-12-01', '2026-12-31', '2026-12-31')).toBe(100);
  });
});
