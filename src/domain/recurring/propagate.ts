/**
 * Decides how an edit to a recurring RULE reaches the occurrences it already
 * generated. Pure: the caller (data/local/recurringEdit.ts) applies the plan.
 *
 * The principle: an occurrence follows the rule ONLY in the fields the user
 * never touched. "Untouched" is judged field by field against what the OLD
 * rule would have produced, so a hand-edited amount survives while the
 * category still propagates. Paid/cancelled/past occurrences are history and
 * are never looked at.
 */
import { calculateCreditCardCycle } from '../credit-card/cycle';
import { parseISO } from '../dates';
import type { ForeignAmount, ISODate, PaymentMethod, RecurringRule, Transaction } from '../types';
import { expandRecurringRule } from './expansion';

/** Same value as data/local/materialize GENERATED_AT (domain can't import data). */
const NEVER_EDITED = '1970-01-01T00:00:00.000Z';

export interface PropagationChange {
  id: string;
  kind: 'update' | 'remove';
  /** The occurrence's date BEFORE the change. */
  date: ISODate;
  patch: Partial<Transaction>;
  /** New date minus old date, in days (0 when the date did not move). */
  dateDeltaDays: number;
}

function daysBetween(a: ISODate, b: ISODate): number {
  const x = parseISO(a);
  const y = parseISO(b);
  return Math.round((Date.UTC(y.y, y.m - 1, y.d) - Date.UTC(x.y, x.m - 1, x.d)) / 86_400_000);
}

/**
 * THE definition of "the user never touched this occurrence".
 *
 * Either it still carries the generation stamp, or every field a rule
 * propagates still equals what `rule` produces for it. The second clause is
 * needed because propagation itself stamps a real updatedAt (so the change
 * syncs); judging by the stamp alone made propagated rows look hand-edited and
 * a later delete / end date left them behind as orphans.
 */
export function isUntouched(tx: Transaction, rule: RecurringRule | undefined): boolean {
  if (tx.updatedAt === NEVER_EDITED) return true;
  if (!rule || !tx.periodKey) return false;
  const produced = expandRecurringRule({ ...rule, isActive: true }, { from: tx.date, to: tx.date })
    .some((o) => o.periodKey === tx.periodKey);
  return produced && tx.amount === rule.amount && tx.concept === rule.name
    && tx.categoryId === rule.categoryId && tx.paymentMethodId === rule.paymentMethodId;
}

/**
 * A copy's foreign amount, from its rule (audit D-5: copies of a USD 20 rule
 * showed only pesos). Keys always present, undefined when the rule has none,
 * so a patch also clears them.
 */
export function foreignOf(rule: ForeignAmount): { currency: string | undefined; originalAmount: number | undefined; fxRate: number | undefined } {
  const foreign = !!rule.currency && rule.originalAmount != null && !!rule.fxRate;
  return {
    currency: foreign ? rule.currency : undefined,
    originalAmount: foreign ? rule.originalAmount : undefined,
    fxRate: foreign ? rule.fxRate : undefined,
  };
}

export function planPropagation(
  oldRule: RecurringRule,
  next: RecurringRule,
  occurrences: readonly Transaction[],
  today: ISODate,
  methodById: ReadonlyMap<string, PaymentMethod>,
): PropagationChange[] {
  // Switching a rule off never touched existing occurrences; keep it that way.
  if (!next.isActive) return [];
  const targets = occurrences.filter(
    (t) => t.recurringRuleId === next.id && t.status === 'pending' && t.date >= today && t.periodKey,
  );
  if (targets.length === 0) return [];

  const dates = targets.map((t) => t.date).sort();
  const last = dates[dates.length - 1]!;
  // From the 1st of the earliest month: a day moved earlier in the same month
  // lands before the occurrence's current date.
  const first = dates[0]!;
  // Likewise to the end of the last month: a day moved later must still be found.
  const from = `${first.slice(0, 7)}-01`;
  const to = `${last.slice(0, 7)}-31`;
  const newByKey = new Map(expandRecurringRule(next, { from, to }).map((o) => [o.periodKey, o]));
  const oldActive = { ...oldRule, isActive: true };

  const changes: PropagationChange[] = [];
  for (const tx of targets) {
    const key = tx.periodKey!;
    const target = newByKey.get(key);
    if (!target) {
      // Falls outside the new rule (end date, pattern, start date). Only
      // a row nobody edited is deleted; an edited one is the user's data.
      if (isUntouched(tx, oldRule)) {
        changes.push({ id: tx.id, kind: 'remove', date: tx.date, patch: {}, dateDeltaDays: 0 });
      }
      continue;
    }

    const patch: Partial<Transaction> = {};
    if (tx.amount === oldRule.amount && next.amount !== tx.amount) {
      patch.amount = next.amount;
      // Its foreign amount goes with it (or away, if the rule is in pesos now).
      Object.assign(patch, foreignOf(next));
    }
    if (tx.concept === oldRule.name && next.name !== tx.concept) patch.concept = next.name;
    // The category belongs to the series: every pending copy follows it (see
    // categoryDrift). A null rule category never wipes one set by hand.
    if (next.categoryId && next.categoryId !== tx.categoryId) patch.categoryId = next.categoryId;
    // The pocket too: an Ahorro series fills the pocket its rule names.
    const pocket = next.pocketId ?? null;
    if (pocket !== (tx.pocketId ?? null) && (pocket || (tx.pocketId ?? null) === (oldRule.pocketId ?? null))) {
      patch.pocketId = pocket;
    }
    if (tx.paymentMethodId === oldRule.paymentMethodId && next.paymentMethodId !== tx.paymentMethodId) {
      patch.paymentMethodId = next.paymentMethodId;
    }
    // The date follows only if the old rule would have put it exactly here.
    const oldProduced = expandRecurringRule(oldActive, { from: tx.date, to: tx.date })
      .some((o) => o.periodKey === key);
    if (oldProduced && target.date !== tx.date) patch.date = target.date;

    if (patch.date !== undefined || patch.paymentMethodId !== undefined) {
      const date = patch.date ?? tx.date;
      const methodId = patch.paymentMethodId !== undefined ? patch.paymentMethodId : tx.paymentMethodId;
      const method = methodId ? methodById.get(methodId) : undefined;
      const cycle = method?.type === 'credit'
        ? calculateCreditCardCycle(date, method.cutoffDay, method.paymentDay)
        : null;
      patch.cycleCutoffDate = cycle?.cycleCutoff;
      patch.cyclePaymentDate = cycle?.paymentDate;
    }

    if (Object.keys(patch).length === 0) continue;
    changes.push({
      id: tx.id, kind: 'update', date: tx.date, patch,
      dateDeltaDays: patch.date ? daysBetween(tx.date, patch.date) : 0,
    });
  }
  return changes;
}

/**
 * Old cached clients expand a 'custom' rule as if it were yearly and write
 * pending rows keyed ruleId:YYYY. Those rows are never edited (GENERATED_AT)
 * and their periodKey is not one the real expansion produces, so they are
 * safe to delete. Only rows inside `range` are judged: outside it we can't
 * know what the rule produces.
 */
export function staleCustomOccurrences(
  rule: RecurringRule,
  occurrences: readonly Transaction[],
  range: { from: ISODate; to: ISODate },
): Transaction[] {
  if (rule.frequency !== 'custom' || !rule.isActive) return [];
  const valid = new Set(expandRecurringRule(rule, range).map((o) => o.periodKey));
  return occurrences.filter(
    (t) => t.recurringRuleId === rule.id && t.status === 'pending' && t.updatedAt === NEVER_EDITED
      && t.periodKey && t.date >= range.from && t.date <= range.to && !valid.has(t.periodKey),
  );
}

/**
 * Deleting a rule removes what it hasn't delivered yet: pending, from today on,
 * never edited. Paid, past and hand-edited occurrences stay in the history.
 */
export function removableOnRuleDelete(
  rule: RecurringRule,
  occurrences: readonly Transaction[],
  today: ISODate,
): Transaction[] {
  return occurrences.filter(
    (t) => t.recurringRuleId === rule.id && t.status === 'pending' && t.date >= today && isUntouched(t, rule),
  );
}

/**
 * Whether a pending copy still takes its rule's category and day: one never
 * edited, or written before the rule's last save. A copy edited by hand after
 * that (moved to the 8th, or to another category, only this month) keeps the
 * edit; it used to snap back the next time the app opened (audit D-3).
 */
export function followsRule(t: Pick<Transaction, 'updatedAt'>, rule: Pick<RecurringRule, 'updatedAt'>): boolean {
  if (t.updatedAt === NEVER_EDITED) return true;
  const edited = Date.parse(t.updatedAt);
  const saved = Date.parse(rule.updatedAt);
  // A rule never saved (no date) has nothing to compare against: it leads.
  return Number.isNaN(edited) || Number.isNaN(saved) || edited <= saved;
}

/**
 * Pending occurrences, from `from` on, whose category is not their rule's.
 *
 * Users start with everything in "Otros" and split it into categories later
 * by editing the rules. Copies that drifted from their rule (written by
 * another device, or before the rule changed) used to stay in "Otros"
 * forever: propagation read the mismatch as a hand edit. Budgets, Análisis
 * and Step up AI then never saw the new categories in the coming months.
 * The category is the series': pending copies follow the rule. Paid ones
 * are history and stay as they are.
 */
export function categoryDrift(
  rules: readonly RecurringRule[],
  occurrences: readonly Transaction[],
  from: ISODate,
): Array<{ id: string; categoryId: string }> {
  const byId = new Map(rules.filter((r) => r.isActive && r.categoryId).map((r) => [r.id, r]));
  const out: Array<{ id: string; categoryId: string }> = [];
  for (const t of occurrences) {
    const rule = t.recurringRuleId ? byId.get(t.recurringRuleId) : undefined;
    if (rule && t.status === 'pending' && t.date >= from && t.categoryId !== rule.categoryId && followsRule(t, rule)) {
      out.push({ id: t.id, categoryId: rule.categoryId! });
    }
  }
  return out;
}

/**
 * Pending occurrences, from `from` on, that are not in their rule's pocket.
 * Same story as categoryDrift: a copy written while the rule had lost its
 * pocket (an edit in Repetidos used to drop it) went to "Sin asignar". A rule
 * without a pocket never clears one set by hand.
 */
export function pocketDrift(
  rules: readonly RecurringRule[],
  occurrences: readonly Transaction[],
  from: ISODate,
): Array<{ id: string; pocketId: string }> {
  const byId = new Map(rules.filter((r) => r.isActive && r.pocketId).map((r) => [r.id, r]));
  const out: Array<{ id: string; pocketId: string }> = [];
  for (const t of occurrences) {
    const rule = t.recurringRuleId ? byId.get(t.recurringRuleId) : undefined;
    if (rule && t.status === 'pending' && t.date >= from && t.pocketId !== rule.pocketId && followsRule(t, rule)) {
      out.push({ id: t.id, pocketId: rule.pocketId! });
    }
  }
  return out;
}

/**
 * Pending occurrences, from `from` on, whose date is not the one their rule
 * gives that period. Same story as categoryDrift: a copy written before the
 * rule's day changed (or by another device) kept its old date, and Inicio
 * showed iCloud "venció 13 Oct" while the rule said day 22. The date is the
 * series': pending copies follow the rule. Paid ones are history.
 */
export function dateDrift(
  rules: readonly RecurringRule[],
  occurrences: readonly Transaction[],
  from: ISODate,
): Array<{ id: string; date: ISODate; dateDeltaDays: number }> {
  const out: Array<{ id: string; date: ISODate; dateDeltaDays: number }> = [];
  for (const rule of rules) {
    if (!rule.isActive) continue;
    const mine = occurrences.filter(
      (t) => t.recurringRuleId === rule.id && t.status === 'pending' && t.date >= from && t.periodKey,
    );
    if (mine.length === 0) continue;
    const last = mine.map((t) => t.date).sort().pop()!;
    const to = `${Number(last.slice(0, 4)) + 1}-12-31`;
    const dateByKey = new Map(expandRecurringRule(rule, { from: `${from.slice(0, 4)}-01-01`, to })
      .map((o) => [o.periodKey, o.date]));
    for (const t of mine) {
      const date = dateByKey.get(t.periodKey!);
      if (date && date !== t.date && followsRule(t, rule)) out.push({ id: t.id, date, dateDeltaDays: daysBetween(t.date, date) });
    }
  }
  return out;
}
