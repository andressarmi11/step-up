import { describe, expect, it } from 'vitest';
import { balanceTotals, paidTotals, untilSameDay } from './balanceTotals';
import { countsInAnalytics, SAVINGS_CATEGORY_ID, type Transaction } from '../types';

const tx = (p: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36), type: 'expense', concept: 'x', amount: 0, date: '2026-11-12', categoryId: 'c', paymentMethodId: null,
  status: 'paid', quincenaKey: null, createdAt: '2026-11-12T10:00:00Z', updatedAt: '2026-11-12T10:00:00Z', ...p,
});

describe('balanceTotals (audit 2026-12-05, FIN-3: the case of mesa A)', () => {
  it('counts the month as Análisis does: pending included, Ahorro apart, card payment out', () => {
    const totals = balanceTotals([
      tx({ type: 'income', amount: 4_000_000 }),
      tx({ type: 'income', amount: 4_000_000, status: 'pending' }),
      tx({ amount: 500_000 }),
      tx({ amount: 300_000, categoryId: SAVINGS_CATEGORY_ID }),
      tx({ amount: 1_200_000, status: 'pending' }),
      tx({ amount: 1_000_000, paymentMethodId: 'mc' }),
      tx({ id: 'cardpay:mc:2026-12-02:x', amount: 1_000_000, categoryId: null, savingsOut: true }),
      tx({ amount: 99, status: 'cancelled' }),
    ]);
    expect(totals).toEqual({ income: 8_000_000, expense: 2_700_000, saved: 300_000 });
  });
});

describe('balanceTotals (audit 2026-12-09, FIN-1/FIN-5: same as Análisis)', () => {
  it('leaves out Sacar, Saldo a favor, card rests, Ajuste de cuadre and shared loans', () => {
    const month = [
      tx({ type: 'income', amount: 1_000_000 }),
      tx({ id: 'carry:2026-10-Q2', type: 'income', amount: 50_000, categoryId: null }),
      tx({ amount: 300_000, categoryId: SAVINGS_CATEGORY_ID }),
      tx({ amount: 200_000, categoryId: SAVINGS_CATEGORY_ID, savingsOut: true }),
      tx({ id: 'cardrest:mc:2026-11-15:out', amount: 70_000, categoryId: null }),
      tx({ amount: 9_000, categoryId: null, concept: 'Ajuste de cuadre' }),
      tx({ amount: 40_000, sharedKind: 'lent' }),
      tx({ type: 'income', amount: 40_000, sharedKind: 'reimbursement' }),
      tx({ amount: 100_000 }),
    ];
    const totals = balanceTotals(month);
    expect(totals).toEqual({ income: 1_000_000, expense: 100_000, saved: 300_000 });
    // Análisis sums what countsInAnalytics lets through: the same three numbers.
    const counted = month.filter(countsInAnalytics);
    expect(balanceTotals(counted)).toEqual(totals);
  });
});

describe('paidTotals (audit 2026-12-11, FIN-1: Inicio › Resumen, D1 a)', () => {
  it('the case of mesa A: Saldo a favor, Ahorro, cuadre and loans stay out; pending too', () => {
    const totals = paidTotals([
      tx({ type: 'income', amount: 2_000_000 }),
      tx({ id: 'carry:2026-12-Q1', type: 'income', amount: 300_000, categoryId: null }),
      tx({ amount: 500_000, categoryId: SAVINGS_CATEGORY_ID }),
      tx({ amount: 400_000 }),
      tx({ amount: 100_000, categoryId: null, concept: 'Ajuste de cuadre' }),
      tx({ amount: 50_000, sharedKind: 'lent' }),
      tx({ amount: 250_000, status: 'pending' }),
    ]);
    expect(totals).toEqual({ income: 2_000_000, expense: 400_000, saved: 500_000 });
  });
});

describe('untilSameDay (audit 2026-12-14, FIN-1: "vs la anterior", D1 a)', () => {
  it('day 3 of the quincena is compared with day 3 of the previous one', () => {
    const prev = [
      tx({ amount: 40_000, date: '2026-11-25' }),
      tx({ amount: 40_000, date: '2026-11-27' }),
      tx({ amount: 1_020_000, date: '2026-12-05' }),
    ];
    const now = [tx({ amount: 40_000, date: '2026-12-10' }), tx({ amount: 40_000, date: '2026-12-12' })];
    const before = paidTotals(untilSameDay(prev, '2026-11-25', '2026-12-10', '2026-12-12'));
    // Same pace, same figure: 0 %, not −93 % against the whole quincena.
    expect(before.expense).toBe(paidTotals(now).expense);
  });
  it('the last day reaches the whole previous quincena', () => {
    const prev = [tx({ amount: 10, date: '2026-11-25' }), tx({ amount: 20, date: '2026-12-09' })];
    expect(untilSameDay(prev, '2026-11-25', '2026-12-10', '2026-12-24')).toHaveLength(2);
  });
});
