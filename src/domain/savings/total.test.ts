import { describe, expect, it } from 'vitest';
import { savingsChange, savingsDelta, savingsTotal } from './total';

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
