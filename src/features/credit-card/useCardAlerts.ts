import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { levelOf, type BudgetAlertLevel } from '@/domain/budget/alerts';
import { calculateAvailableCredit } from '@/domain/credit-card/availableCredit';
import { formatMoney } from '@/domain/money/format';
import type { Transaction } from '@/domain/types';
import { canNotify, notifyLocal, readAlertMode } from '@/features/budgets/useBudgetAlerts';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { todayISO } from '@/lib/todayISO';

const SEEN_KEY = 'stepup.cardAlertsSeen';
/** Same as the budget alert: only a card that moved lately warns, not a whole history pulled on a new phone. */
const RECENT_MS = 6 * 60 * 60 * 1000;

/**
 * Alerta de cupo (auditoría 1.3.0, propuesta 5): the budget alert's machinery
 * on each card's limit. One notice at 80 % (if chosen in Presupuestos) and one
 * at 100 %; once the card drops back under 80 % (statement paid) it can warn
 * again. Uses the same switch as the budget alerts.
 */
export function useCardAlerts(ready: boolean): void {
  const t = useT();
  const cards = useLiveQuery(async () => (await localRepository.listPaymentMethods()).filter((m) => m.type === 'credit' && m.creditLimit), []);
  const watching = (cards?.length ?? 0) > 0;
  const transactions = useLiveQuery(() => (watching ? db.transactions.toArray() : Promise.resolve<Transaction[]>([])), [watching]);

  useEffect(() => {
    if (!ready || !cards || !transactions || cards.length === 0) return;
    const mode = readAlertMode();
    if (mode === 'off') return;
    let seen: Record<string, BudgetAlertLevel> = {};
    try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as typeof seen; } catch { /* starts empty */ }
    const today = todayISO();
    const since = Date.now() - RECENT_MS;
    const due: Array<{ id: string; title: string; body: string }> = [];
    let changed = false;
    for (const card of cards) {
      const credit = calculateAvailableCredit(card, transactions, today);
      if (!credit || credit.cupo <= 0) continue;
      const key = `${card.id}|${credit.cupo}`;
      const level = levelOf(credit.used, credit.cupo, mode);
      if (!level) { if (seen[key]) { delete seen[key]; changed = true; } continue; }
      if ((seen[key] ?? 0) >= level) continue;
      const moved = transactions.some((tx) => tx.paymentMethodId === card.id && Date.parse(tx.updatedAt) >= since);
      seen[key] = level;
      changed = true;
      if (!moved) continue;
      const pct = Math.floor((credit.used / credit.cupo) * 100);
      due.push({
        id: `card-${card.id}-${level}`,
        title: fill(t(level === 100 ? 'card.alertFull' : 'card.alertNear'), { name: card.name, pct: String(pct) }),
        body: fill(t(credit.available < 0 ? 'card.alertOver' : 'card.alertLeft'), { amount: formatMoney(Math.abs(credit.available)) }),
      });
    }
    if (!changed) return;
    let cancelled = false;
    void (async () => {
      if (due.length && (!(await canNotify()) || cancelled)) return;
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { return; /* could repeat forever */ }
      for (const a of due) await notifyLocal(a.id, a.id, a.title, a.body, 'tarjeta').catch(() => { /* the bar on Tarjeta still shows it */ });
    })();
    return () => { cancelled = true; };
  }, [ready, cards, transactions, t]);
}
