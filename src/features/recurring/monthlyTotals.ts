import { monthlyEquivalent } from '@/domain/recurring/monthly';
import type { RecurringRule } from '@/domain/types';

export { monthlyEquivalent };

/** Active rules only, rounded to whole units like every amount in the app. */
export function monthlyTotals(rules: RecurringRule[]): { income: number; expense: number } {
  let income = 0;
  let expense = 0;
  for (const r of rules) {
    if (!r.isActive) continue;
    if (r.type === 'income') income += monthlyEquivalent(r);
    else expense += monthlyEquivalent(r);
  }
  return { income: Math.round(income), expense: Math.round(expense) };
}
