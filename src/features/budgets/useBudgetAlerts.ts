import { useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/data/db';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { budgetAlerts, type BudgetAlert, type BudgetAlertMode, type SeenLevels } from '@/domain/budget/alerts';
import { budgetColumns, budgetMonthOf } from '@/features/analytics/BudgetColumns';
import { payDaysOf, periodMonthOf } from '@/domain/period/period';
import { displayMonth } from '@/domain/period/display';
import { countsInAnalytics, type Transaction } from '@/domain/types';
import { formatMoney } from '@/domain/money/format';
import { monthName } from '@/components/ui/MonthNav';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { todayISO } from '@/lib/todayISO';
import { IS_NATIVE } from '@/lib/native';

const MODE_KEY = 'stepup.budgetAlerts';
const SEEN_KEY = 'stepup.budgetAlertsSeen';
/**
 * Only a category that got a new expense lately can warn. A new phone pulls
 * the whole history on its first sync; without this, every limit already
 * reached would ring at once.
 */
const RECENT_MS = 6 * 60 * 60 * 1000;

export function readAlertMode(): BudgetAlertMode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'off' || v === 'full' ? v : 'all';
  } catch { return 'all'; }
}

export function writeAlertMode(mode: BudgetAlertMode): void {
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* private mode: stays the default */ }
}

function readSeen(): SeenLevels {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as SeenLevels; } catch { return {}; }
}

export async function canNotify(): Promise<boolean> {
  if (IS_NATIVE) {
    const n = await import('@/lib/nativeNotifications');
    return n.remindersOn() && (await n.nativePermission()) === 'granted';
  }
  return typeof Notification !== 'undefined' && Notification.permission === 'granted' && !!navigator.serviceWorker;
}

async function show(alert: BudgetAlert, title: string, body: string): Promise<void> {
  await notifyLocal(`budget-${alert.categoryId}-${alert.level}`, `budget-${alert.categoryId}`, title, body, 'ajustes/presupuestos');
}

/** One local notice: native on the phone app, through the service worker on the web. Also the card's cupo alert. */
export async function notifyLocal(id: string, tag: string, title: string, body: string, url: string): Promise<void> {
  if (IS_NATIVE) {
    const n = await import('@/lib/nativeNotifications');
    await n.notifyNow(id, title, body);
    return;
  }
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification(title, { body, tag, data: { url } });
}

/**
 * Aviso de presupuesto: watches this month's spending limits and sends one
 * notice when a category reaches 80 % (if chosen) and one at 100 %. Local on
 * purpose, like usePlanEndNotice: an expense only counts once it's in the
 * app (inbox entries count when confirmed), and the app is open right then.
 */
export function useBudgetAlerts(ready: boolean): void {
  const t = useT();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const schedule = useMemo(() => payDaysOf(settings), [settings]);
  const today = todayISO();
  const { y, m } = displayMonth(periodMonthOf(today, schedule), schedule);
  const month = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
  const budgets = useLiveQuery(() => localRepository.listBudgets(y, m), [y, m]);
  // Without a budget this month there's nothing to watch: no second read of
  // every movement on each change (audit G-4).
  const watching = (budgets?.length ?? 0) > 0;
  const transactions = useLiveQuery(() => (watching ? db.transactions.toArray() : Promise.resolve<Transaction[]>([])), [watching]);
  const categories = useLiveQuery(() => localRepository.listCategories(), []);

  useEffect(() => {
    if (!ready || !transactions || !categories || !budgets || budgets.length === 0) return;
    const mode = readAlertMode();
    if (mode === 'off') return;
    const counted = transactions.filter(countsInAnalytics);
    const since = Date.now() - RECENT_MS;
    const recent = new Set(counted
      .filter((tx: Transaction) => tx.type === 'expense' && tx.categoryId && Date.parse(tx.updatedAt) >= since
        && budgetMonthOf(tx, schedule) === month)
      .map((tx) => tx.categoryId!));
    if (recent.size === 0) return;
    const columns = budgetColumns(categories, budgets, counted, schedule).filter((c) => recent.has(c.category.id));
    const { alerts, seen } = budgetAlerts(columns, month, mode, readSeen());
    if (alerts.length === 0) return;
    let cancelled = false;
    void (async () => {
      if (!(await canNotify()) || cancelled) return;
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { return; /* could repeat forever */ }
      for (const a of alerts) {
        const title = fill(t(a.level === 100 ? (a.left < 0 ? 'budgetAlert.overTitle' : 'budgetAlert.fullTitle') : 'budgetAlert.nearTitle'), {
          name: a.name, pct: String(a.pct),
        });
        const body = fill(t(a.left < 0 ? 'budgetAlert.overBody' : 'budgetAlert.leftBody'), {
          amount: formatMoney(Math.abs(a.left)), month: monthName(m),
        });
        await show(a, title, body).catch(() => { /* no service worker: the bar in Presupuestos still shows it */ });
      }
    })();
    return () => { cancelled = true; };
  }, [ready, transactions, categories, budgets, schedule, month, m, t]);
}
