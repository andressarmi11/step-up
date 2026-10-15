import { useEffect } from 'react';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { deletedIdsOf } from '@/data/sync/tombstones';
import { carryToCreate } from '@/domain/period/carry';
import { normalizePayDays, rangeFromKey } from '@/domain/period/period';
import { withResolvedPeriods } from '@/domain/period/resolve';
import { translate } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { nowISO, todayISO } from '@/lib/todayISO';
import { periodLabel } from './periodName';

/**
 * Saldo a favor (Índigo §2): once the cloud data is down, the pay period
 * that just closed passes what it left to the running one as income. Runs
 * again when the app comes back to the front, which is when a period may
 * have closed meanwhile.
 */
export function useCarryOver(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const run = () => void createCarry().catch((e: unknown) => console.error(e));
    run();
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [ready]);
}

export async function createCarry(today = todayISO()): Promise<void> {
  const settings = await localRepository.getSettings();
  if (!settings.onboardedAt) return;
  const transactions = await db.transactions.toArray();
  if (transactions.length === 0) return;
  const existing = new Set([
    ...transactions.map((t) => t.id),
    ...deletedIdsOf(await db.deletions.toArray(), 'transactions'),
  ]);
  const plan = carryToCreate(withResolvedPeriods(transactions, settings.payDays), today, settings.payDays, existing);
  if (!plan) return;
  const payDays = normalizePayDays(settings.payDays);
  const range = rangeFromKey(plan.from, payDays);
  const name = periodLabel(payDays, range.index - 1, Number(plan.from.slice(5, 7)));
  const now = nowISO();
  await localRepository.saveTransaction({
    id: plan.id, type: 'income', concept: translate('home.carryConcept'), amount: plan.amount, date: plan.date,
    notes: fill(translate(payDays.length > 1 ? 'home.carryNoteFortnight' : 'home.carryNoteMonth'), { period: name }),
    categoryId: null, paymentMethodId: null, status: 'paid', quincenaKey: null,
    createdAt: now, updatedAt: now,
  });
}
