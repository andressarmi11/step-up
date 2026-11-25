/**
 * "Balance de <periodo>" (2026-11-24): the period's income as one circle.
 * Each spending category takes its part, then Ahorro, then what is left
 * (Libre). When more went out than came in there is no Libre and the
 * circle is what went out.
 *
 * Same numbers as the balance: balance = income − spend − saved + funded
 * (what a trip pocket paid is spending, but not the period's money).
 */
export interface IncomeSlice {
  /** A category id, 'none', '__other__', '__savings__' or '__free__'. */
  id: string;
  amount: number;
  color: string;
}

export interface IncomeCircle {
  slices: IncomeSlice[];
  /** What the whole circle stands for. */
  total: number;
  /** Each slice's share in whole percent: of what came in, or of the circle when nothing came in. */
  pcts: number[];
  balance: number;
}

export const SAVINGS_SLICE = '__savings__';
export const FREE_SLICE = '__free__';

/** Whole percents that add up to `sum` (largest remainder), so the parts never read 99% or 101%. */
export function wholePercents(values: readonly number[], base: number, sum = 100): number[] {
  if (base <= 0) return values.map(() => 0);
  const raw = values.map((v) => (v / base) * 100);
  const floors = raw.map(Math.floor);
  let left = Math.round(Math.min(sum, raw.reduce((a, b) => a + b, 0))) - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - floors[i]!, i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floors[i]! += 1;
    left -= 1;
  }
  return floors;
}

export function incomeCircle({ categories, income, saved, funded, savingsColor, freeColor }: {
  categories: readonly IncomeSlice[];
  income: number;
  saved: number;
  funded: number;
  savingsColor: string;
  freeColor: string;
}): IncomeCircle {
  const spend = categories.reduce((a, c) => a + c.amount, 0);
  const balance = income - spend - saved + funded;
  const slices: IncomeSlice[] = categories.filter((c) => c.amount > 0);
  if (saved > 0) slices.push({ id: SAVINGS_SLICE, amount: saved, color: savingsColor });
  if (balance > 0) slices.push({ id: FREE_SLICE, amount: balance, color: freeColor });
  const total = slices.reduce((a, s) => a + s.amount, 0);
  // Of what came in; with no income, of the circle itself.
  const base = income > 0 ? income : total;
  const pcts = income > 0 && balance >= 0 && funded === 0
    ? wholePercents(slices.map((s) => s.amount), base)
    : slices.map((s) => (base > 0 ? Math.round((s.amount / base) * 100) : 0));
  return { slices, total, pcts, balance };
}
