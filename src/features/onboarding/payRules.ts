import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { materializeRecurringRules } from '@/data/local/materialize';
import { calculatePeriod, normalizePayDays, payDaysOf } from '@/domain/period/period';
import type { RecurringRule, Settings } from '@/domain/types';
import { nowISO, todayISO } from '@/lib/todayISO';

/**
 * "¿Cuánto te entra?" (audit 1.3.0, P-1): the pay as a repeating income,
 * one monthly rule per pay day, from the start of the running period. The
 * copy of a pay day already past counts as received, so "Puedes gastar
 * hoy" has an income from the first day.
 */
export async function savePayRules(amount: number, settings: Pick<Settings, 'payDays' | 'payDayShift'>, name: string): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) return;
  const today = todayISO();
  const start = calculatePeriod(today, payDaysOf(settings)).start;
  const ids: string[] = [];
  for (const day of normalizePayDays(settings.payDays)) {
    const rule: RecurringRule = {
      id: crypto.randomUUID(), name, type: 'income', amount: Math.round(amount),
      categoryId: null, paymentMethodId: null, frequency: 'monthly', dayOfMonth: day,
      startDate: start, isActive: true, updatedAt: '',
    };
    await localRepository.saveRecurringRule(rule);
    ids.push(rule.id);
  }
  await materializeRecurringRules();
  const now = nowISO();
  const past = await db.transactions
    .filter((tx) => tx.recurringRuleId !== undefined && ids.includes(tx.recurringRuleId) && tx.status === 'pending' && tx.date <= today)
    .toArray();
  for (const tx of past) await localRepository.saveTransaction({ ...tx, status: 'paid', updatedAt: now });
}

/** Whether any income repeats already: the pay is set. */
export async function hasPayRule(): Promise<boolean> {
  return (await db.recurringRules.filter((r) => r.type === 'income' && r.isActive).count()) > 0;
}
