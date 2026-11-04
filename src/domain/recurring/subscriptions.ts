import { normalizeText } from '@/domain/nlp/numbers';
import { SAVINGS_CATEGORY_ID, type ISODate, type RecurringRule, type Transaction } from '@/domain/types';
import { monthlyEquivalent } from '@/features/recurring/monthlyTotals';
import { nextOccurrences } from './expansion';

/**
 * "Suscripciones" (novedades-producto §6): the repeating fixed expenses, and
 * charges that look like one but aren't a repeating yet. Rules on the phone,
 * no AI, like Step up AI.
 */

/** What the bank SMS reader writes when there's no merchant: not a place. */
const GENERIC = new Set(['pago qr', 'transferencia', 'retiro', 'compra', 'pago']);
/** ±10 % around the middle amount, so "Mercado" in the same shop doesn't pass. */
const TOLERANCE = 0.1;
const MONTHS = 3;

export const merchantKey = (concept: string) => normalizeText(concept).replace(/\s+/g, ' ').trim();

const monthOf = (iso: ISODate) => iso.slice(0, 7);
function prevMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

export interface Detected {
  key: string;
  name: string;
  amount: number;
  day: number;
  lastDate: ISODate;
  categoryId: string | null;
  paymentMethodId: string | null;
}

/** A repeating fixed expense: active, an expense, and not a saving. */
export function isSubscriptionRule(r: RecurringRule): boolean {
  return r.isActive && r.type === 'expense' && !r.pocketId && r.categoryId !== SAVINGS_CATEGORY_ID;
}

/**
 * Same merchant, once a month, 3 months in a row up to this month or the
 * last one, each amount within ±10 % of the middle one. Not a repeating
 * yet (by link or by name), and not one the user chose to ignore.
 */
export function detectSubscriptions(
  transactions: Transaction[], rules: RecurringRule[], ignored: ReadonlySet<string>, today: ISODate,
): Detected[] {
  const ruleNames = new Set(rules.map((r) => merchantKey(r.name)));
  const byKey = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.status === 'cancelled' || tx.date > today) continue;
    if (tx.recurringRuleId || tx.installmentGroupId || tx.savingsOut || tx.sharedKind || tx.categoryId === SAVINGS_CATEGORY_ID) continue;
    const key = merchantKey(tx.concept);
    if (!key || GENERIC.has(key) || ruleNames.has(key) || ignored.has(key)) continue;
    (byKey.get(key) ?? byKey.set(key, []).get(key)!).push(tx);
  }
  const thisMonth = monthOf(today);
  const out: Detected[] = [];
  for (const [key, txs] of byKey) {
    const perMonth = new Map<string, Transaction[]>();
    for (const tx of txs) (perMonth.get(monthOf(tx.date)) ?? perMonth.set(monthOf(tx.date), []).get(monthOf(tx.date))!).push(tx);
    // The streak ends this month, or last month when this month's charge hasn't come yet.
    let m = perMonth.has(thisMonth) ? thisMonth : prevMonth(thisMonth);
    const streak: Transaction[] = [];
    while (streak.length < MONTHS) {
      const list = perMonth.get(m);
      if (!list || list.length !== 1) break; // twice in a month is shopping, not a subscription
      streak.push(list[0]!);
      m = prevMonth(m);
    }
    if (streak.length < MONTHS) continue;
    const mid = [...streak.map((t) => t.amount)].sort((a, b) => a - b)[1]!;
    if (streak.some((t) => Math.abs(t.amount - mid) > mid * TOLERANCE)) continue;
    const last = streak[0]!;
    out.push({
      key, name: last.concept.trim(), amount: last.amount, day: Number(last.date.slice(8, 10)), lastDate: last.date,
      categoryId: last.categoryId, paymentMethodId: last.paymentMethodId,
    });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

/** The repeating a detected charge becomes: monthly, on its day, from the next one on. */
export function ruleFromDetected(d: Detected, id: string): RecurringRule {
  const [y, m] = d.lastDate.split('-').map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return {
    id, name: d.name, type: 'expense', amount: d.amount, categoryId: d.categoryId, paymentMethodId: d.paymentMethodId,
    frequency: 'monthly', dayOfMonth: d.day, startDate: next, isActive: true, pocketId: null, updatedAt: '',
  };
}

export interface Subscription {
  rule: RecurringRule;
  monthly: number;
  next: ISODate | null;
  /** The last price rise in the past 3 months: by how much and since when. */
  rise: { by: number; since: ISODate } | null;
}

/** The repeatings that are fixed costs, with their next charge and a recent price rise. */
export function subscriptions(rules: RecurringRule[], transactions: Transaction[], today: ISODate): Subscription[] {
  const copies = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (!tx.recurringRuleId || tx.status === 'cancelled' || tx.date > today) continue;
    (copies.get(tx.recurringRuleId) ?? copies.set(tx.recurringRuleId, []).get(tx.recurringRuleId)!).push(tx);
  }
  const [ty, tm] = today.split('-').map(Number) as [number, number];
  const cutoff = `${tm <= 3 ? ty - 1 : ty}-${String(((tm + 8) % 12) + 1).padStart(2, '0')}-01`;
  return rules.filter(isSubscriptionRule).map((rule) => {
    const past = (copies.get(rule.id) ?? []).sort((a, b) => a.date.localeCompare(b.date));
    let rise: Subscription['rise'] = null;
    for (let i = past.length - 1; i > 0; i--) {
      const diff = past[i]!.amount - past[i - 1]!.amount;
      if (diff === 0) continue;
      if (diff > 0 && past[i]!.date >= cutoff) rise = { by: diff, since: past[i]!.date };
      break;
    }
    return { rule, monthly: Math.round(monthlyEquivalent(rule)), next: nextOccurrences(rule, today, 1)[0] ?? null, rise };
  }).sort((a, b) => b.monthly - a.monthly);
}
