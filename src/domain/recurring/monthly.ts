/**
 * What a rule adds up to in an average month. One function for Repetidos
 * ("Entran / Salen al mes"), subscriptions and the savings plan (audit
 * 2026-11-15, FIN-14: there were two that disagreed). It reads the pattern
 * the same way expandRecurringRule does: a valid interval first, a month
 * list only without one, and a custom rule with no valid pattern generates
 * nothing, so it is worth 0.
 */
import { cleanInterval, cleanMonths } from './expansion';
import type { RecurringRule } from '../types';

/** Average weeks in a month (52 / 12). */
const WEEKS_PER_MONTH = 52 / 12;

export function monthlyEquivalent(rule: Pick<RecurringRule, 'amount' | 'frequency' | 'interval' | 'months'>): number {
  switch (rule.frequency) {
    case 'monthly': return rule.amount;
    // Every 14 days is 26 times a year, not 24 (FIN-4).
    case 'biweekly': return (rule.amount * 26) / 12;
    case 'weekly': return rule.amount * WEEKS_PER_MONTH;
    case 'yearly': return rule.amount / 12;
    case 'custom': {
      const interval = cleanInterval(rule.interval);
      if (interval) {
        return interval.unit === 'months' ? rule.amount / interval.every : (rule.amount * WEEKS_PER_MONTH) / interval.every;
      }
      const months = rule.interval ? undefined : cleanMonths(rule.months);
      return months ? (rule.amount * months.length) / 12 : 0;
    }
  }
}
