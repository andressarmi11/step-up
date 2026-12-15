/**
 * The month's Ingresos, Egresos and Ahorro exactly as Análisis › "Balance de
 * <mes>" counts them (audit 2026-12-05, FIN-3; Root's D1 a): everything of
 * the month, still pending included; Egresos without Ahorro; Ahorro what was
 * set aside this month (not the savings balance). Inicio › Lista and
 * Calendario show these, so the same month reads the same in both screens.
 * Filtered with countsInAnalytics (audit 2026-12-09, FIN-1/FIN-5): "Sacar",
 * Saldo a favor, shared loans, card rests and the Ajuste de cuadre stay out.
 */
import { addDays, parseISO, toISO } from '../dates';
import { countsInAnalytics, isFromSavings, SAVINGS_CATEGORY_ID, type ISODate, type Transaction } from '../types';

export function balanceTotals(transactions: readonly Transaction[]): { income: number; expense: number; saved: number } {
  let income = 0;
  let expense = 0;
  let saved = 0;
  for (const t of transactions) {
    // Back to the available from savings: no income, the month's Ahorro net of it (Root, 2026-12-15).
    if (t.status !== 'cancelled' && isFromSavings(t)) { saved -= t.amount; continue; }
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

/**
 * "vs la anterior" (audit 2026-12-14, FIN-1; Root's D1 a): while a quincena
 * runs, compare it with the previous one only up to the same day (the same
 * number of days since it began), so day 3 is not set against 15 full days.
 * Rows of the previous period dated after that point are left out.
 */
export function untilSameDay(prev: readonly Transaction[], prevStart: ISODate, start: ISODate, today: ISODate): Transaction[] {
  const days = Math.round((Date.parse(today) - Date.parse(start)) / 86_400_000);
  const cutoff = toISO(addDays(parseISO(prevStart), days));
  return prev.filter((t) => t.date <= cutoff);
}
