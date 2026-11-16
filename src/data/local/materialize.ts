/**
 * Turns recurring RULES into real INSTANCES within a time window.
 *
 * Never touches an instance that already exists (won't overwrite if the
 * user already marked it paid or edited it) — only adds the ones that are
 * missing. The real protection against duplicates is the UNIQUE index
 * [recurringRuleId+periodKey] in Dexie (see data/db.ts); this just avoids
 * doing extra work.
 *
 * The window is a parameter. It used to be fixed at +95 days from today,
 * so a "no end date" rule created in September would get cut off in
 * December and the following months would come up empty. Now the screen
 * explicitly asks for the month it's looking at (ensureMonthMaterialized).
 */
import { addDays, daysInMonth, parseISO, toISO } from '@/domain/dates';
import { calculateCreditCardCycle } from '@/domain/credit-card/cycle';
import { expandRecurringRule } from '@/domain/recurring/expansion';
import { categoryDrift, dateDrift, foreignOf, pocketDrift, staleCustomOccurrences } from '@/domain/recurring/propagate';
import { atDayRate, needsDayRate } from '@/domain/recurring/fxRefresh';
import { loadRatesOn } from '@/lib/fxRates';
import type { ISODate, RecurringRule, Transaction } from '@/domain/types';
import { nowISO, todayISO } from '@/lib/todayISO';
import { db } from '../db';
import { deletedIdsOf, makeTombstone } from '../sync/tombstones';
import { requestSyncSoon } from '../sync/useCloudSync';

const WINDOW_BEFORE_DAYS = 31; // in case a rule was left unmaterialized last month
const WINDOW_AFTER_DAYS = 95; // ~3 months ahead, for "upcoming payments"

/**
 * The updatedAt of a GENERATED occurrence: older than any real edit.
 *
 * It used to be "now". Every device generates the same occurrence on its
 * own, so a browser that generated "Rent, February" after you had already
 * checked it on your phone held the newer copy — pending — and sync kept
 * it and uploaded it. The check vanished everywhere. A copy nobody has
 * touched yet has to lose against one somebody did touch.
 */
export const GENERATED_AT = '1970-01-01T00:00:00.000Z';

/**
 * A recurring instance's id IS its identity: rule + period.
 *
 * It used to be a randomUUID(). That made it impossible to honor a
 * deletion: the tombstone stores the row's id, and with a random id there
 * was no way to know which occurrence it belonged to once it was deleted.
 * The result: you deleted "Rent, September" and it was reborn on the next
 * start-up.
 *
 * Being deterministic, the tombstone already says which occurrence died,
 * and it travels between devices without needing a new column.
 *
 * It's still not guessable from the outside: ruleId is a randomUUID.
 */
export function occurrenceId(ruleId: string, periodKey: string): string {
  return `${ruleId}:${periodKey}`;
}

export interface Range {
  from: ISODate;
  to: ISODate;
}

/** The default window at start-up: last month and the ~3 following ones. */
export function defaultRange(today = todayISO()): Range {
  const t = parseISO(today);
  return {
    from: toISO(addDays(t, -WINDOW_BEFORE_DAYS)),
    to: toISO(addDays(t, WINDOW_AFTER_DAYS)),
  };
}

/**
 * How far ahead occurrences are ever generated: two years.
 *
 * Every screen that pages through months asks for its range, and nothing
 * bounded it: tapping "next year" in Analytics fifty times wrote ~12,000
 * pending rows for 20 rules, all of which then sync to the server and
 * stay there. Two years covers any real forecast; past it a screen just
 * shows the months without their recurring payments. Here and not in each
 * screen, so Home, Transactions and Analytics share one limit.
 */
export const MAX_AHEAD_DAYS = 730;

/** `range` cut at the horizon; null when it lies entirely beyond it. */
export function withinHorizon(range: Range, today = todayISO()): Range | null {
  const horizon = toISO(addDays(parseISO(today), MAX_AHEAD_DAYS));
  if (range.from > horizon) return null;
  return { from: range.from, to: range.to < horizon ? range.to : horizon };
}

/**
 * Ranges already generated in this session, for one set of rules.
 *
 * Every page turn (Home, Transactions, Analytics) asked for its range, and
 * each call scanned the whole transactions table to find what was missing —
 * even for months already generated a moment ago. Paging back and forth
 * paid that scan every time. Now a range inside one already done is free.
 *
 * Keyed on the rules: creating, editing or switching off a rule (here or
 * pulled from another device) changes the signature and forgets it all.
 * In memory only, so a reload starts clean.
 */
let coveredFor = '';
let covered: Range[] = [];

export function rulesSignature(rules: RecurringRule[]): string {
  return rules.map((r) => `${r.id}:${r.updatedAt}:${r.isActive ? 1 : 0}`).sort().join('|');
}

/** Whether `range` lies inside one of the ranges already generated. */
export function isCovered(done: readonly Range[], range: Range): boolean {
  return done.some((c) => c.from <= range.from && range.to <= c.to);
}

let fxRefreshedOn: string | null = null;

/**
 * Copies in another currency take the rate of their day once it comes
 * (audit 2026-11-15, FIN-8; fxRefresh.ts). Once a day, the last month only.
 * The copy keeps GENERATED_AT: every device works it out the same way, and a
 * copy someone ticked or edited still wins over it in sync.
 */
async function refreshForeignCopies(today = todayISO()): Promise<void> {
  if (fxRefreshedOn === today) return;
  fxRefreshedOn = today;
  const from = defaultRange(today).from;
  const copies = (await db.transactions.where('date').between(from, today, true, true).toArray())
    .filter((t) => needsDayRate(t, today, GENERATED_AT));
  if (copies.length === 0) return;
  const main = (await db.settings.get('singleton'))?.currency;
  const updates: Array<{ key: string; changes: { amount: number; fxRate: number } }> = [];
  for (const t of copies) {
    const table = await loadRatesOn(main ?? 'COP', t.date, today).catch(() => null);
    const next = atDayRate(t, table?.perUnit[t.currency!]);
    if (next) updates.push({ key: t.id, changes: { amount: next.amount, fxRate: next.fxRate! } });
  }
  if (updates.length > 0) await db.transactions.bulkUpdate(updates);
}

export async function materializeRecurringRules(requested: Range = defaultRange()): Promise<number> {
  void refreshForeignCopies().catch(() => { fxRefreshedOn = null; });
  const range = withinHorizon(requested);
  if (!range) return 0;
  // The repeating shared movements reach the same month (sync/shared.ts).
  void import('../sync/shared').then((m) => m.extendSharedHorizon(range.to)).catch(() => 0);
  const [allRules, paymentMethods] = await Promise.all([
    db.recurringRules.toArray(),
    db.paymentMethods.toArray(),
  ]);
  const signature = rulesSignature(allRules);
  if (signature !== coveredFor) {
    coveredFor = signature;
    covered = [];
  }
  if (isCovered(covered, range)) return 0;

  const rules = allRules.filter((r) => r.isActive);
  if (rules.length === 0) return 0;

  const methodById = new Map(paymentMethods.map((m) => [m.id, m]));

  // A single read of what already exists, instead of a query per
  // occurrence. With a one-year window that's ~12 occurrences per rule,
  // and before that meant 12 round-trips to IndexedDB per rule, on every
  // month change.
  const existing = new Set<string>();
  const customRuleIds = new Set(rules.filter((r) => r.frequency === 'custom').map((r) => r.id));
  const pendingCustom: Transaction[] = [];
  const pendingRecurring: Transaction[] = [];
  await db.transactions.each((tx) => {
    if (tx.recurringRuleId && tx.status === 'pending') pendingRecurring.push(tx);
    if (tx.recurringRuleId && tx.periodKey) existing.add(`${tx.recurringRuleId}|${tx.periodKey}`);
    if (tx.recurringRuleId && customRuleIds.has(tx.recurringRuleId) && tx.status === 'pending') pendingCustom.push(tx);
  });

  // Pending copies follow their rule's category from this month on, so a rule
  // moved out of "Otros" reaches the months already generated (categoryDrift).
  const drift = categoryDrift(rules, pendingRecurring, `${todayISO().slice(0, 7)}-01`);
  if (drift.length > 0) {
    const at = nowISO();
    await db.transaction('rw', db.transactions, async () => {
      for (const d of drift) await db.transactions.update(d.id, { categoryId: d.categoryId, updatedAt: at });
    });
    requestSyncSoon();
  }

  // And the pocket: an Ahorro copy goes to its rule's pocket (pocketDrift).
  const pocketMoved = pocketDrift(rules, pendingRecurring, `${todayISO().slice(0, 7)}-01`);
  if (pocketMoved.length > 0) {
    const at = nowISO();
    await db.transaction('rw', db.transactions, async () => {
      for (const d of pocketMoved) await db.transactions.update(d.id, { pocketId: d.pocketId, updatedAt: at });
    });
    requestSyncSoon();
  }

  // Same for the date: a copy left on an old day of the rule moves to the
  // rule's day for its period, with its card cycle and reminders.
  const moved = dateDrift(rules, pendingRecurring, `${todayISO().slice(0, 7)}-01`);
  if (moved.length > 0) {
    const at = nowISO();
    const byId = new Map(pendingRecurring.map((t) => [t.id, t]));
    await db.transaction('rw', [db.transactions, db.reminders], async () => {
      for (const m of moved) {
        const methodId = byId.get(m.id)?.paymentMethodId;
        const method = methodId ? methodById.get(methodId) : undefined;
        const cycle = method?.type === 'credit'
          ? calculateCreditCardCycle(m.date, method.cutoffDay, method.paymentDay)
          : null;
        await db.transactions.update(m.id, {
          date: m.date, cycleCutoffDate: cycle?.cycleCutoff, cyclePaymentDate: cycle?.paymentDate, updatedAt: at,
        });
        const shift = m.dateDeltaDays * 86_400_000;
        await db.reminders.where('transactionId').equals(m.id).modify((r) => {
          r.remindAt = new Date(Date.parse(r.remindAt) + shift).toISOString();
          r.updatedAt = at;
        });
      }
    });
    requestSyncSoon();
  }

  // An old cached client expands 'custom' as yearly (ruleId:YYYY). Clean up
  // those untouched ghosts, with tombstones so they don't come back via sync.
  const ghosts = rules.flatMap((r) => staleCustomOccurrences(r, pendingCustom, range));
  if (ghosts.length > 0) {
    const at = nowISO();
    await db.transaction('rw', [db.transactions, db.reminders, db.deletions], async () => {
      for (const g of ghosts) {
        await db.transactions.delete(g.id);
        await db.reminders.where('transactionId').equals(g.id).delete();
        await db.deletions.put(makeTombstone('transactions', g.id, at));
        existing.delete(`${g.recurringRuleId}|${g.periodKey}`);
      }
    });
  }

  // And what the user DELETED. Without this, materializing becomes a
  // resurrection machine: the deleted instance is no longer among the
  // live ones, so it got recreated on the next start-up or when
  // navigating between months.
  const deletedIds = deletedIdsOf(await db.deletions.toArray(), 'transactions');

  const fresh: Transaction[] = [];
  for (const rule of rules) {
    const method = rule.paymentMethodId ? methodById.get(rule.paymentMethodId) : undefined;
    for (const occ of expandRecurringRule(rule, range)) {
      if (existing.has(`${rule.id}|${occ.periodKey}`)) continue;
      const id = occurrenceId(rule.id, occ.periodKey);
      if (deletedIds.has(id)) continue;
      existing.add(`${rule.id}|${occ.periodKey}`);

      const cycle = method?.type === 'credit'
        ? calculateCreditCardCycle(occ.date, method.cutoffDay, method.paymentDay)
        : null;

      const now = nowISO();
      fresh.push({
        id,
        type: rule.type,
        concept: rule.name,
        amount: rule.amount,
        date: occ.date,
        categoryId: rule.categoryId,
        paymentMethodId: rule.paymentMethodId,
        status: 'pending',
        quincenaKey: null,
        recurringRuleId: rule.id,
        periodKey: occ.periodKey,
        cycleCutoffDate: cycle?.cycleCutoff,
        cyclePaymentDate: cycle?.paymentDate,
        ...(rule.pocketId ? { pocketId: rule.pocketId } : {}),
        ...(foreignOf(rule).currency ? foreignOf(rule) : {}),
        createdAt: now,
        updatedAt: GENERATED_AT,
      });
    }
  }

  if (fresh.length > 0) {
    // Tolerant bulkAdd: if another tab put the same instance in first, the
    // unique index rejects just that row instead of taking down the whole batch.
    await db.transactions.bulkAdd(fresh).catch((e: unknown) => {
      if (!(e instanceof Error) || !e.name.includes('Bulk')) throw e;
    });
  }
  // Only after the write went through: a failed call must be retried.
  if (signature === coveredFor) covered.push(range);
  return fresh.length;
}

/**
 * Ensures a specific month has its recurring instances. Called by
 * Dashboard and Transactions every time the visible month changes, so
 * navigating to next year's March shows the rent just like today.
 *
 * The whole month is requested plus a 10-day cushion on each side: the
 * "25th pay period" of one month stretches into the 9th of the next.
 */
export async function ensureMonthMaterialized(year: number, month: number): Promise<number> {
  const from = toISO(addDays({ y: year, m: month, d: 1 }, -10));
  const to = toISO(addDays({ y: year, m: month, d: daysInMonth(year, month) }, 10));
  return materializeRecurringRules({ from, to });
}
