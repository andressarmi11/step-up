/**
 * The month's Ingresos, Egresos and Ahorro exactly as Análisis › "Balance de
 * <mes>" counts them (audit 2026-12-05, FIN-3; Root's D1 a): everything of
 * the month, still pending included; Egresos without Ahorro; Ahorro what was
 * set aside this month (not the savings balance). Inicio › Lista and
 * Calendario show these, so the same month reads the same in both screens.
 */
import { SAVINGS_CATEGORY_ID, type Transaction } from '../types';

export function balanceTotals(transactions: readonly Transaction[]): { income: number; expense: number; saved: number } {
  let income = 0;
  let expense = 0;
  let saved = 0;
  for (const t of transactions) {
    if (t.status === 'cancelled') continue;
    if (t.type === 'income') income += t.amount;
    else if (t.categoryId === SAVINGS_CATEGORY_ID) saved += t.amount;
    else if (!t.savingsOut) expense += t.amount;
  }
  return { income, expense, saved };
}
