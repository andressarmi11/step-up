import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useAllTransactions } from '@/data/local/allTransactions';
import { DEFAULT_SETTINGS, localRepository } from '@/data/local/localRepository';
import { nextPeriodKey, periodMoney, usualDaily } from '@/domain/period/forecast';
import { calculatePeriod, payDaysOf } from '@/domain/period/period';
import { withResolvedPeriods } from '@/domain/period/resolve';
import { useSharedState } from '@/features/shared/useShared';
import { EMPTY } from '@/lib/empty';
import { todayISO } from '@/lib/todayISO';

/** What both screens start from: the running period and the next one, as Inicio counts them. */
export function useMoneyNow() {
  const today = todayISO();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const methods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  const schedule = payDaysOf(settings);
  const loaded = useAllTransactions();
  const { snapshot } = useSharedState();
  const repeating = useMemo(
    () => new Set(snapshot.groups.flatMap((g) => g.expenses.filter((e) => e.recurringId).map((e) => e.id))),
    [snapshot],
  );
  const rows = useMemo(() => withResolvedPeriods(loaded ?? EMPTY, schedule), [loaded, schedule]);
  const key = calculatePeriod(today, schedule).key;
  const base = useMemo(() => periodMoney(rows, key, today, schedule, repeating), [rows, key, today, schedule, repeating]);
  const next = useMemo(() => periodMoney(rows, nextPeriodKey(key, schedule), today, schedule, repeating), [rows, key, today, schedule, repeating]);
  const usual = useMemo(() => usualDaily(rows, today, repeating), [rows, today, repeating]);
  return { loading: loaded === undefined, today, settings, schedule, methods, rows, base, next, usual, repeating };
}
