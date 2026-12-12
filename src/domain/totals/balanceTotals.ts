/**
 * The month's Ingresos, Egresos and Ahorro exactly as Análisis › "Balance de
 * <mes>" counts them (audit 2026-12-05, FIN-3; Root's D1 a): everything of
 * the month, still pending included; Egresos without Ahorro; Ahorro what was
 * set aside this month (not the savings balance). Inicio › Lista and
 * Calendario show these, so the same month reads the same in both screens.
 * Filtered with countsInAnalytics (audit 2026-12-09, FIN-1/FIN-5): "Sacar",
 * Saldo a favor, shared loans, card rests and the Ajuste de cuadre stay out.
 */
import { countsInAnalytics, SAVINGS_CATEGORY_ID, type Transaction } from '../types';

export function balanceTotals(transactions: readonly Transaction[]): { income: number; expense: number; saved: number } {
  let income = 0;
  let expense = 0;
  let saved = 0;
  for (const t of transactions) {
    if (t.status === 'cancelled' || !countsInAnalytics(t)) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.categoryId === SAVINGS_CATEGORY_ID) saved += t.amount;
    else expense += t.amount;
  }
  return { income, expense, saved };
}

/**
 * Inicio › Resumen (audit 2026-12-11, FIN-1; Root's D1 a): the same rule as
 * balanceTotals, but only what already happened ("Gastado" = ya salió).
 */
export function paidTotals(transactions: readonly Transaction[]): { income: number; expense: number; saved: number } {
  return balanceTotals(transactions.filter((t) => t.status === 'paid'));
}
