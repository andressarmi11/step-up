import { describe, expect, it } from 'vitest';
import { budgetColumns, budgetColumnTransactions, budgetMonthOf, cardPaidLater } from './BudgetColumns';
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
  const spending = [tx('2026-07-15', 100), tx('2026-08-15', 200), tx('2026-09-15', 300)];

  it('one column per category even when its kind changes in the range (Tope, then Meta)', () => {
    const cols = budgetColumns([food], [budget(7, 400), budget(8, 400), { ...budget(9, 500), kind: 'goal' }], spending);
    expect(cols).toHaveLength(1);
    expect(cols[0]).toMatchObject({ kind: 'goal', limit: 1300, spent: 600 });
  });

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

describe('spending counts in its pay-cycle month, like Análisis shows it', () => {
  // Root's report: paid on the 10th, a saving on 3 October is September's
  // money ("Septiembre" = 10 Sep – 9 Oct). By the calendar it went to
  // October, and the quarter Jul–Sep showed Ahorro $0.
  it('paid on the 10th, 3 October counts in September', () => {
    expect(budgetMonthOf(tx('2026-10-03', 1), [10])).toBe('2026-09');
    const [col] = budgetColumns([food], [budget(9, 3000)], [tx('2026-10-03', 175)], [10]);
    expect(col!.spent).toBe(175);
  });

  it('paid on the 30th, 3 October is "Octubre"', () => {
    expect(budgetMonthOf(tx('2026-10-03', 1), [30])).toBe('2026-10');
    expect(budgetMonthOf(tx('2026-09-29', 1), [30])).toBe('2026-09');
  });

  it('paid on the 1st, the calendar month', () => {
    expect(budgetMonthOf(tx('2026-10-03', 1), [1])).toBe('2026-10');
  });

  it('a quarter never shows less than the month inside it', () => {
    const budgets = [budget(7, 1000), budget(8, 1000), budget(9, 1000)];
    const spending = [tx('2026-10-03', 175)];
    const month = budgetColumns([food], [budget(9, 1000)], spending, [10])[0]!;
    const quarter = budgetColumns([food], budgets, spending, [10])[0]!;
    expect(quarter.spent).toBeGreaterThanOrEqual(month.spent);
  });
});

describe('budgetMonthsOf — which months a range shows budgets for', () => {
  it('none for a pay period', () => {
    expect(budgetMonthsOf('quincena', '2026-10-07', '2026-09', [10, 25])).toEqual([]);
  });

  it('the month already chosen for a month', () => {
    expect(budgetMonthsOf('mes', '2026-10-07', '2026-10', [10])).toEqual(['2026-10']);
  });

  it('the calendar quarter: on 7 October, Oct – Dec, whatever the pay days', () => {
    expect(budgetMonthsOf('trimestre', '2026-10-07', '2026-09', [10])).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(budgetMonthsOf('trimestre', '2026-09-30', '2026-09', [10])).toEqual(['2026-07', '2026-08', '2026-09']);
  });

  it('the twelve months of the year', () => {
    const months = budgetMonthsOf('año', '2026-10-07', '2026-10', [10]);
    expect(months).toHaveLength(12);
    expect(months[0]).toBe('2026-01');
    expect(months[11]).toBe('2026-12');
  });
});

describe('budgetColumnTransactions — the movements a column adds up', () => {
  const spending = [tx('2026-07-15', 100), tx('2026-08-15', 200), tx('2026-09-15', 300)];

  it('lists only the months with a budget, newest first, summing to the column', () => {
    const budgets = [budget(7, 400), budget(9, 500)];
    const list = budgetColumnTransactions('food', budgets, spending);
    expect(list.map((t) => t.date)).toEqual(['2026-09-15', '2026-07-15']);
    const [col] = budgetColumns([food], budgets, spending);
    expect(list.reduce((a, t) => a + t.amount, 0)).toBe(col!.spent);
  });

  it('follows the pay cycle like the column does', () => {
    const payDays = [10, 25];
    const budgets = [budget(9, 500)];
    const all = [...spending, tx('2026-10-03', 50)];
    const list = budgetColumnTransactions('food', budgets, all, payDays);
    const [col] = budgetColumns([food], budgets, all, payDays);
    expect(list.reduce((a, t) => a + t.amount, 0)).toBe(col!.spent);
  });
});

describe('a card purchase counts in the budget of the day it was made (A-7)', () => {
  // Paid on the 10th and 25th; card cut 15, paid 2 Jan: bought 20 Nov.
  const card = { ...tx('2026-11-20', 380), cyclePaymentDate: '2027-01-02', status: 'pending' as const };

  it('counts in November, not in the month the statement is paid', () => {
    expect(budgetMonthOf(card, [10, 25])).toBe('2026-11');
    const [nov] = budgetColumns([food], [budget(11, 400)], [card], [10, 25]);
    expect(nov!.spent).toBe(380);
    const dec = budgetColumns([food], [{ ...budget(11, 400), month: 12 }], [card], [10, 25]);
    expect(dec[0]!.spent).toBe(0);
  });

  it('the note says how much of it leaves the money later', () => {
    expect(cardPaidLater([budget(11, 400)], [card, tx('2026-11-21', 50)], [10, 25])).toBe(380);
    expect(cardPaidLater([budget(12, 400)], [card], [10, 25])).toBe(0);
  });
});
