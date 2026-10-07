import { describe, expect, it } from 'vitest';
import { budgetColumns } from './BudgetColumns';
import { budgetMonthsOf } from './periodAggregate';
import type { Budget, Category, Transaction } from '@/domain/types';

const food: Category = { id: 'food', name: 'Comida', icon: 'food', color: '#f00', kind: 'expense', isArchived: false, sortOrder: 0, updatedAt: '' } as Category;

function tx(date: string, amount: number): Transaction {
  return {
    id: Math.random().toString(36), type: 'expense', concept: 'x', amount, date,
    categoryId: 'food', paymentMethodId: null, status: 'pending', quincenaKey: null, createdAt: '', updatedAt: '',
  } as Transaction;
}
function budget(month: number, amount: number): Budget {
  return { id: `b${month}`, categoryId: 'food', year: 2026, month, amount } as Budget;
}

describe('budgetColumns — one month or several', () => {
  const spending = [tx('2026-07-05', 100), tx('2026-08-05', 200), tx('2026-09-05', 300)];

  it('one month: its budget against that month only', () => {
    const [col] = budgetColumns([food], [budget(9, 600)], spending);
    expect(col).toMatchObject({ spent: 300, limit: 600, pct: 50 });
  });

  it('a quarter adds up the limits and the spending of its months', () => {
    const [col] = budgetColumns([food], [budget(7, 400), budget(8, 400), budget(9, 400)], spending);
    expect(col).toMatchObject({ spent: 600, limit: 1200, pct: 50 });
  });

  it('a month without a budget brings no spending', () => {
    const [col] = budgetColumns([food], [budget(9, 600)], spending);
    expect(col!.spent).toBe(300);
  });
});

describe('budgetMonthsOf — which months a range shows budgets for', () => {
  it('none for a pay period', () => {
    expect(budgetMonthsOf('quincena', '2026-10-07', '2026-09', [10, 25])).toEqual([]);
  });

  it('the month already chosen for a month', () => {
    expect(budgetMonthsOf('mes', '2026-10-07', '2026-10', [10])).toEqual(['2026-10']);
  });

  it('the quarter by the names on screen: paid on the 10th, 7 Oct is September', () => {
    expect(budgetMonthsOf('trimestre', '2026-10-07', '2026-10', [10])).toEqual(['2026-07', '2026-08', '2026-09']);
  });

  it('the twelve months of the year', () => {
    const months = budgetMonthsOf('año', '2026-10-07', '2026-10', [10]);
    expect(months).toHaveLength(12);
    expect(months[0]).toBe('2026-01');
    expect(months[11]).toBe('2026-12');
  });
});
