/**
 * Resumen para la renta (ideas 2026-12-14, idea 7): what the person wrote
 * down in a calendar year, next to the DIAN limits that oblige a person to
 * file (Estatuto Tributario arts. 592 and 594-3). Orientative only: the app
 * sees what was written down, not the bank, and never the patrimonio.
 *
 * The limits are in UVT of the TAXABLE year (año gravable). Checked
 * 2026-12-15 (siemprealdia.co, cronista.com, gerencie.com):
 * - UVT 2025 = 49.799 (Resolución DIAN 000193 de 2024) → files in 2026.
 * - UVT 2026 = 52.374 (Resolución DIAN 000238 de 2025) → files in 2027.
 * A year not listed uses the last known UVT and says so on screen.
 */
import { countsInAnalytics, isCardPayment, isCashMove, SAVINGS_CATEGORY_ID, type ISODate, type Transaction } from '@/domain/types';

export const UVT: Record<number, number> = { 2025: 49_799, 2026: 52_374 };
/** Ingresos brutos, consumos con tarjeta, compras y consumos, consignaciones. */
export const LIMIT_UVT = 1_400;
/** Patrimonio bruto al 31 de diciembre. */
export const WEALTH_UVT = 4_500;
/** "Te acercas al tope" from this share on. */
export const NEAR = 0.8;

export function uvtFor(year: number): { uvt: number; year: number } {
  if (UVT[year]) return { uvt: UVT[year]!, year };
  const known = Object.keys(UVT).map(Number).sort((a, b) => a - b);
  const pick = known.filter((y) => y <= year).pop() ?? known[0]!;
  return { uvt: UVT[pick]!, year: pick };
}

export interface TaxLine { amount: number; limit: number; share: number }
export interface TaxSummary {
  year: number;
  /** The year whose UVT was used (differs when the year isn't known yet). */
  uvtYear: number;
  uvt: number;
  income: TaxLine;
  card: TaxLine;
  spend: TaxLine;
  wealthLimit: number;
  /** Any line at NEAR or above. */
  near: boolean;
  over: boolean;
}

/** UVT to pesos, rounded to the thousand as DIAN publishes them (E.T. art. 868). */
export const toPesos = (uvts: number, uvt: number) => Math.round((uvts * uvt) / 1000) * 1000;

const line = (amount: number, limit: number): TaxLine => ({ amount, limit, share: limit ? amount / limit : 0 });

/**
 * Income: what came in, received (paid) up to today. Spending: every
 * purchase of the year, a card purchase in cuotas by its purchase date and
 * whole (DIAN counts the purchase, not the cuota), savings, card payments,
 * cash moves and shared settlements left out, as in Análisis.
 */
export function taxSummary(rows: readonly Transaction[], creditIds: ReadonlySet<string>, year: number, today: ISODate): TaxSummary {
  const { uvt, year: uvtYear } = uvtFor(year);
  const limit = toPesos(LIMIT_UVT, uvt);
  const y = String(year);
  let income = 0;
  let card = 0;
  let spend = 0;
  for (const tx of rows) {
    if (tx.status === 'cancelled' || !countsInAnalytics(tx)) continue;
    if (tx.type === 'income') {
      if (tx.status === 'paid' && tx.date <= today && tx.date.startsWith(y)) income += tx.amount;
      continue;
    }
    if (tx.categoryId === SAVINGS_CATEGORY_ID || isCardPayment(tx) || isCashMove(tx)) continue;
    const onCard = !!tx.paymentMethodId && creditIds.has(tx.paymentMethodId);
    const day = tx.installmentGroupId ? (tx.purchaseDate ?? tx.date) : tx.date;
    if (!day.startsWith(y) || day > today) continue;
    // A planned bill not yet paid isn't spent; a card purchase is, once made.
    if (tx.status !== 'paid' && !onCard) continue;
    spend += tx.amount;
    if (onCard) card += tx.amount;
  }
  const lines = [line(income, limit), line(card, limit), line(spend, limit)];
  return {
    year, uvtYear, uvt, income: lines[0]!, card: lines[1]!, spend: lines[2]!, wealthLimit: toPesos(WEALTH_UVT, uvt),
    near: lines.some((l) => l.share >= NEAR), over: lines.some((l) => l.share >= 1),
  };
}
