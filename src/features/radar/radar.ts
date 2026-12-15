/**
 * Radar de gastos (ideas 2026-12-14, idea 5): three things the phone already
 * knows, said once, with rules and no AI:
 * - gasto hormiga: the same place 6 times or more in the last 30 days;
 * - a repeating that went up in price in the last 60 days;
 * - the same charge twice the same day (same place, same amount), in the
 *   last 14 days: maybe a double charge.
 * Repeatings, cuotas, savings, shared settlements and card payments never
 * count: they are planned, not habits.
 */
import { addDays, parseISO, toISO } from '@/domain/dates';
import { merchantKey, subscriptions } from '@/domain/recurring/subscriptions';
import { countsInAnalytics, isCardPayment, isCashMove, SAVINGS_CATEGORY_ID, type ISODate, type RecurringRule, type Transaction } from '@/domain/types';
import { merchantGroups } from '@/features/analytics/byMerchant';

export const ANT_MIN = 6;
/** Gasto hormiga is small each time (Root, 2026-12-15): only purchases up to this, in pesos. */
export const ANT_MAX_COP = 50_000;
const ANT_DAYS = 30;
const RISE_DAYS = 60;
const TWICE_DAYS = 14;

export type RadarFinding =
  | { kind: 'ant'; key: string; name: string; count: number; amount: number; categoryId: string | null }
  | { kind: 'rise'; key: string; name: string; by: number; since: ISODate; amount: number; categoryId: string | null }
  | { kind: 'twice'; key: string; name: string; amount: number; date: ISODate; ids: string[]; categoryId: string | null };

const back = (today: ISODate, days: number) => toISO(addDays(parseISO(today), -days));

/** A habit, not a plan: what the radar looks at. */
function everyday(tx: Transaction, today: ISODate): boolean {
  return tx.type === 'expense' && tx.status !== 'cancelled' && tx.date <= today && countsInAnalytics(tx)
    && !tx.recurringRuleId && !tx.installmentGroupId && !tx.sharedKind && tx.categoryId !== SAVINGS_CATEGORY_ID
    && !isCardPayment(tx) && !isCashMove(tx);
}

export function radarFindings(
  transactions: readonly Transaction[], rules: readonly RecurringRule[], today: ISODate, ignored: ReadonlySet<string> = new Set(),
  /** Largest purchase that counts as hormiga; none = any (money not in pesos). */
  antMax: number = ANT_MAX_COP,
): RadarFinding[] {
  const out: RadarFinding[] = [];
  const antFrom = back(today, ANT_DAYS - 1);
  const recent = transactions.filter((tx) => tx.date >= antFrom && everyday(tx, today));

  // Gasto hormiga: most money first. The month in the key, so "Ya lo vi" lasts a month.
  for (const g of merchantGroups(recent.filter((tx) => tx.amount <= antMax))) {
    if (g.count < ANT_MIN) continue;
    const key = `ant:${merchantKey(g.name)}:${today.slice(0, 7)}`;
    out.push({ kind: 'ant', key, name: g.name, count: g.count, amount: g.amount, categoryId: g.transactions[0]?.categoryId ?? null });
  }

  // Price rises of repeatings, only recent ones.
  const riseFrom = back(today, RISE_DAYS);
  for (const s of subscriptions([...rules], [...transactions], today)) {
    if (!s.rise || s.rise.since < riseFrom) continue;
    out.push({
      kind: 'rise', key: `rise:${s.rule.id}:${s.rise.since}`, name: s.rule.name, by: s.rise.by, since: s.rise.since,
      amount: s.rule.amount, categoryId: s.rule.categoryId,
    });
  }

  // Same place, same amount, same day.
  const twiceFrom = back(today, TWICE_DAYS - 1);
  const same = new Map<string, Transaction[]>();
  for (const tx of recent) {
    // Paid only: a planned bill isn't a charge yet (audit 2026-12-15, P2-10).
    if (tx.date < twiceFrom || tx.status !== 'paid') continue;
    const k = `${tx.date}|${merchantKey(tx.concept)}|${tx.amount}`;
    if (!merchantKey(tx.concept)) continue;
    (same.get(k) ?? same.set(k, []).get(k)!).push(tx);
  }
  for (const list of same.values()) {
    if (list.length < 2) continue;
    const first = list[0]!;
    const ids = list.map((x) => x.id).sort();
    out.push({ kind: 'twice', key: `twice:${ids.join(',')}`, name: first.concept.trim(), amount: first.amount, date: first.date, ids, categoryId: first.categoryId });
  }

  const order = { twice: 0, rise: 1, ant: 2 } as const;
  return out.filter((f) => !ignored.has(f.key)).sort((a, b) => order[a.kind] - order[b.kind] || b.amount - a.amount);
}
