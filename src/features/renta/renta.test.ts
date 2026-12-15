import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/domain/types';
import { taxSummary, uvtFor } from './renta';

let n = 0;
const tx = (type: 'income' | 'expense', amount: number, date: string, extra: Partial<Transaction> = {}) =>
  ({ id: `t${n++}`, type, concept: 'x', amount, date, categoryId: 'c', paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '', ...extra }) as Transaction;
const CARDS = new Set(['visa']);

describe('uvtFor', () => {
  it('uses the UVT of the taxable year, or the last known one', () => {
    expect(uvtFor(2025)).toEqual({ uvt: 49_799, year: 2025 });
    expect(uvtFor(2026)).toEqual({ uvt: 52_374, year: 2026 });
    expect(uvtFor(2027)).toEqual({ uvt: 52_374, year: 2026 });
  });
});

describe('taxSummary', () => {
  it('sets the 1.400 UVT limits: 69.719.000 for 2025, 73.324.000 for 2026, rounded as DIAN does', () => {
    expect(taxSummary([], CARDS, 2025, '2026-12-15').income.limit).toBe(69_719_000);
    const s = taxSummary([], CARDS, 2026, '2026-12-15');
    expect(s.income.limit).toBe(73_324_000);
    expect(s.wealthLimit).toBe(235_683_000);
    expect(taxSummary([], CARDS, 2025, '2026-12-15').wealthLimit).toBe(224_096_000);
  });

  it('adds income received in the year and leaves out carries and planned income', () => {
    const s = taxSummary([
      tx('income', 5_000_000, '2026-01-25'),
      tx('income', 5_000_000, '2025-12-25'),
      tx('income', 900, '2026-02-10', { id: 'carry:2026-01-Q2' }),
      tx('income', 5_000_000, '2026-12-25', { status: 'pending' }),
    ], CARDS, 2026, '2026-12-15');
    expect(s.income.amount).toBe(5_000_000);
  });

  it('counts card purchases whole by purchase date, and leaves out savings and planned bills', () => {
    const s = taxSummary([
      tx('expense', 100, '2026-03-01'),
      tx('expense', 50, '2026-12-20', { paymentMethodId: 'visa', status: 'pending', installmentGroupId: 'g', purchaseDate: '2026-11-20' }),
      tx('expense', 50, '2027-01-20', { paymentMethodId: 'visa', status: 'pending', installmentGroupId: 'g', purchaseDate: '2026-11-20' }),
      tx('expense', 30, '2026-12-01', { paymentMethodId: 'visa', status: 'pending' }),
      tx('expense', 999, '2026-05-01', { categoryId: 'cat-ahorro' }),
      tx('expense', 999, '2026-12-01', { status: 'pending' }),
    ], CARDS, 2026, '2026-12-15');
    expect(s.spend.amount).toBe(230);
    expect(s.card.amount).toBe(130);
  });

  it('says near from 80 % of a limit and over from 100 %', () => {
    const near = taxSummary([tx('income', 60_000_000, '2026-06-01')], CARDS, 2026, '2026-12-15');
    expect(near.near).toBe(true);
    expect(near.over).toBe(false);
    expect(taxSummary([tx('income', 74_000_000, '2026-06-01')], CARDS, 2026, '2026-12-15').over).toBe(true);
  });
});

describe('taxSummary, audit 2026-12-15', () => {
  it('counts a 48-cuota purchase whole in its year', () => {
    const rows = Array.from({ length: 48 }, (_, i) => {
      const m = 12 + i;
      const date = `${2026 + Math.floor((m - 1) / 12)}-${String(((m - 1) % 12) + 1).padStart(2, '0')}-20`;
      return tx('expense', 10, date, { paymentMethodId: 'visa', status: 'pending', installmentGroupId: 'g48', purchaseDate: '2026-12-01' });
    });
    expect(taxSummary(rows, CARDS, 2026, '2026-12-15').card.amount).toBe(480);
  });
});
