/**
 * "Sacar · A tu disponible" (1.54.0, Root's option A, 2026-12-15): asks
 * "¿Seguro?" with what changes (Mis ahorros, Te queda, Puedes gastar hoy),
 * writes the `fromsav:` income and offers Deshacer at the top.
 */
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { showToast } from '@/components/ui/Toast';
import { localRepository } from '@/data/local/localRepository';
import { formatMoney } from '@/domain/money/format';
import { availableChange, fromSavingsRow } from '@/domain/savings/toAvailable';
import { useMoneyNow } from '@/features/forecast/useMoneyNow';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { nowISO } from '@/lib/todayISO';

export interface ToAvailable {
  amount: number;
  pocketId: string | null;
  /** The pocket's name (or Sin asignar), and what it holds now. */
  from: string;
  saved: number;
  /** Mis ahorros as a whole, for the row: the pocket's when it's all there is. */
  total: number;
}

/** Returns a function that confirms and saves; true once saved. */
export function useToAvailable(): (a: ToAvailable) => Promise<boolean> {
  const t = useT();
  const { rows, base, repeating, today } = useMoneyNow();
  return async ({ amount, pocketId, from, saved, total }) => {
    const m = formatMoney;
    const c = availableChange(rows, base.key, today, base.end, amount, repeating);
    const ok = await confirmAction({
      tone: 'q10',
      title: t('cf.toAvailableTitle'),
      body: fill(t('cf.toAvailableBody'), { amount: m(amount) }),
      rows: [
        ...(total !== saved ? [{ label: from, value: `${m(saved)} → ${m(saved - amount)}` }] : []),
        { label: t('home.mySavings'), value: `${m(total)} → ${m(total - amount)}` },
        { label: t('cf.toAvailableLeft'), value: `${m(c.left[0])} → ${m(c.left[1])}`, tone: 'pos' },
        { label: t('cf.toAvailableToday'), value: `${m(c.today[0])} → ${m(c.today[1])}`, tone: 'pos' },
      ],
      confirmLabel: t('cf.toAvailableGo'),
    });
    if (!ok) return false;
    haptic('medium');
    const tx = fromSavingsRow({ amount, date: today, pocketId, concept: t('move.conceptBack'), now: nowISO(), uuid: crypto.randomUUID() });
    await localRepository.saveTransaction(tx);
    showToast(fill(t('pk.toastBack'), { amount: m(amount) }), () => { void localRepository.deleteTransaction(tx.id); });
    return true;
  };
}
