import { payDaysOf } from '@/domain/period/period';
import { useEffect } from 'react';
import { liveQuery } from 'dexie';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { deletedIdsOf } from '@/data/sync/tombstones';
import { planCarries } from '@/domain/period/carry';
import { translate } from '@/i18n/language';
import { nowISO, todayISO } from '@/lib/todayISO';
import { carryNote } from './periodName';

/**
 * Saldo a favor (Índigo §2): once the cloud data is down, the pay periods
 * that closed pass what they left to the next one as income. Runs again when
 * the app comes back to the front (a period may have closed meanwhile) and,
 * a moment after, whenever a movement changes: a carry is derived from its
 * period, so a late SMS dated in a closed period corrects it (audit A1).
 */
export function useCarryOver(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const run = () => void syncCarries().catch((e: unknown) => console.error(e));
    run();
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVisible);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let first = true;
    // count(), not toArray(): Dexie re-runs it on any write to the table, without
    // reading every row each time (F-9). The value itself isn't used.
    const subscription = liveQuery(() => db.transactions.count())
      .subscribe(() => {
        if (first) { first = false; return; }
        clearTimeout(timer);
        timer = setTimeout(run, 800);
      });
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, [ready]);
}

/** Writes every carry that changed (domain/period/carry.ts, planCarries). */
export async function syncCarries(today = todayISO()): Promise<void> {
  const settings = await localRepository.getSettings();
  if (!settings.onboardedAt) return;
  const transactions = await db.transactions.toArray();
  if (transactions.length === 0) return;
  const deleted = new Set(deletedIdsOf(await db.deletions.toArray(), 'transactions'));
  const writes = planCarries(transactions, today, payDaysOf(settings), deleted);
  const byId = new Map(transactions.map((t) => [t.id, t]));
  for (const w of writes) {
    const now = nowISO();
    const existing = byId.get(w.id);
    const type = w.type ?? 'income';
    const concept = translate(type === 'income' ? 'home.carryConcept' : 'home.carryEarlyConcept');
    await localRepository.saveTransaction(existing
      ? { ...existing, type, concept, amount: w.amount, date: w.date, updatedAt: now }
      : {
        id: w.id, type, concept, amount: w.amount, date: w.date,
        notes: carryNote(w.from, payDaysOf(settings)),
        categoryId: null, paymentMethodId: null, status: 'paid', quincenaKey: null,
        createdAt: now, updatedAt: now,
      });
  }
}
