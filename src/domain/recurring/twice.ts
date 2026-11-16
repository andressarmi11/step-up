/**
 * "Dos veces al mes (días X y Y)" (audit 2026-11-15, FIN-4; Root chose D12 a):
 * a Colombian "quincena" is two fixed days (15 and 30, or 10 and 25), not
 * every 14 days. Like the pay set up in onboarding (payRules.ts), it is two
 * monthly rules, one per day, each with the full amount of one payment.
 */
import type { RecurringRule } from '../types';

export function twiceAMonth(rule: RecurringRule, firstDay: number, secondDay: number, secondId: string): [RecurringRule, RecurringRule] {
  const [a, b] = firstDay <= secondDay ? [firstDay, secondDay] : [secondDay, firstDay];
  const base: RecurringRule = { ...rule, frequency: 'monthly', interval: undefined, months: undefined };
  return [{ ...base, dayOfMonth: a }, { ...base, id: secondId, dayOfMonth: b }];
}
