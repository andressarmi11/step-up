import { describe, expect, it } from 'vitest';
import { balanceAmount, SAVINGS_CATEGORY_ID, type Transaction } from '../types';
import { calculateMonthFlow } from './available';

const tx = (over: Partial<Transaction>) => ({ id: 'x', type: 'expense', amount: 100, categoryId: 'cat-hogar', status: 'paid', ...over }) as Transaction;

describe('what a pocket paid never leaves Te queda (VIAJES.md)', () => {
  it('takes the funded part off the expense, and only off expenses', () => {
    expect(balanceAmount(tx({ fundedAmount: 70 }))).toBe(30);
    expect(balanceAmount(tx({ fundedAmount: 900 }))).toBe(0);
    expect(balanceAmount(tx({}))).toBe(100);
    expect(balanceAmount(tx({ type: 'income', fundedAmount: 70 }))).toBe(100);
    expect(balanceAmount(tx({ categoryId: SAVINGS_CATEGORY_ID, fundedAmount: 70 }))).toBe(100);
  });

  it('counts only the rest in the month flow', () => {
    const flow = calculateMonthFlow([tx({ fundedAmount: 70 }), tx({ status: 'pending', fundedAmount: 20 })]);
    expect(flow.paid).toBe(30);
    expect(flow.toPay).toBe(80);
  });
});
