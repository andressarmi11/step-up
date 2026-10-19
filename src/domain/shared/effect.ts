/**
 * How a shared account reaches each member's own finances (COMPARTIDAS.md,
 * "Cómo afecta las finanzas de cada miembro"). Each device writes its own
 * user's transactions from the account; nobody writes anyone else's.
 *
 *  - My share of an expense → an expense for MY share (never the total), in
 *    my own category for it. Paid if I paid; pending if someone else did,
 *    until what I've paid them covers it (coveredDebts).
 *  - What I paid for the others → 'lent': out of "Te queda", not an expense.
 *    Without it, being paid back would raise "Te queda" by money that never
 *    left it.
 *  - What the others still owe me for an expense I paid → a PENDING
 *    'reimbursement' per person and expense ("Falta recibir", like my own
 *    pending shares are "Falta pagar"), for exactly what's left: what they
 *    paid me in money is already its own row below, so it never counts
 *    twice; when it reaches zero the row goes.
 *  - The part of it settled by what I owe them (they paid things of mine)
 *    → a PAID 'reimbursement': that money came back to me as the thing
 *    they paid for me, which is already my expense. Without it, "Te
 *    queda" would count the same money out twice.
 *  - Someone pays me → 'reimbursement': raises "Te queda", not income.
 *  - I pay someone → nothing new: my share was already there; it only turns
 *    my pending shares with them into paid ones.
 *
 * The ids are fixed per expense/payment and member, so two devices of the
 * same person write the same rows instead of duplicating them, and the
 * global uniqueness of transaction ids holds (member ids are unique).
 */
import { addDays, clampDay, parseISO, shiftMonth, toISO } from '../dates';
import { SAVINGS_CATEGORY_ID, type ISODate, type Transaction } from '../types';
import { coveredDebts, receivables, type Receivable } from './balance';
import { toUnits } from './money';
import { kindSign, type SharedExpense, type SharedFrequency, type SharedGroup } from './types';

export interface EffectContext {
  /** The user's main currency. */
  mainCurrency: string;
  /** Units of the main currency per unit of `currency`; null if not known yet. */
  rate: (currency: string) => number | null;
  /** The user's own category for a shared expense's key and category name (null = none). */
  categoryIdFor: (key: string, name?: string | null, type?: 'expense' | 'income') => string | null;
  /** Display name of a member of the group. */
  nameOf: (group: SharedGroup, memberId: string) => string;
  texts: {
    shareNote: (groupName: string, total: string) => string;
    lentConcept: (concept: string) => string;
    lentNote: (groupName: string) => string;
    reimbursementConcept: (name: string) => string;
    reimbursementNote: (groupName: string) => string;
    dueConcept: (name: string, concept: string) => string;
    dueNote: (groupName: string) => string;
    offsetConcept: (name: string, concept: string) => string;
    offsetNote: (groupName: string) => string;
  };
  /** Formats a shared amount (smallest units, shared/money.ts) in its currency, for the notes. */
  money: (amount: number, currency: string) => string;
  now: string;
  /** The user's local day; a movement dated after it is scheduled (pending). Defaults to `now`'s day. */
  today?: string;
}

export const shareTxId = (expenseId: string, memberId: string) => `shared:${expenseId}:${memberId}`;
export const lentTxId = (expenseId: string, memberId: string) => `shared:${expenseId}:${memberId}:lent`;
export const reimbursementTxId = (settlementId: string) => `shared-pay:${settlementId}`;
export const dueTxId = (expenseId: string, memberId: string) => `shared:${expenseId}:${memberId}:due`;
export const offsetTxId = (expenseId: string, memberId: string) => `shared:${expenseId}:${memberId}:offset`;

type Draft = Pick<Transaction,
  'id' | 'type' | 'concept' | 'date' | 'status' | 'notes' | 'sharedKind' | 'sharedGroupId' | 'sharedExpenseId' | 'sharedSettlementId' | 'savingsOut'
> & {
  categoryKey: string | null; categoryName?: string | null; savings?: boolean; original: number; currency: string;
  /** The id this row had while it was still an upcoming copy (upcoming()). */
  alias?: string;
};

/** How far ahead repeating shared movements show up, like the user's own repeating ones (materialize.ts). */
export const UPCOMING_DAYS = 95;

/** The day a repeating movement falls on its n-th time: shared_rec_date (migration 0024). */
export function ruleDate(start: ISODate, frequency: SharedFrequency, n: number): ISODate {
  const s = parseISO(start);
  if (frequency === 'weekly') return toISO(addDays(s, 7 * n));
  if (frequency === 'biweekly') return toISO(addDays(s, 14 * n));
  const { y, m } = shiftMonth(s.y, s.m, frequency === 'yearly' ? 12 * n : n);
  return toISO({ y, m, d: clampDay(y, m, s.d) });
}

export const upcomingExpenseId = (ruleId: string, date: ISODate) => `rec:${ruleId}:${date}`;

/**
 * The coming times of each repeating movement, up to UPCOMING_DAYS: the
 * server only writes one on its day (shared_materialize), but my own
 * finances should see it coming, pending, like my own repeating ones.
 * Each is a copy of the last one written; on its day the real one takes
 * its place (reconcileShared carries over what I set on the copy).
 */
export function upcoming(group: SharedGroup, today: ISODate): SharedExpense[] {
  const until = toISO(addDays(parseISO(today), UPCOMING_DAYS));
  const out: SharedExpense[] = [];
  for (const r of group.recurring) {
    const own = group.expenses.filter((e) => e.recurringId === r.id);
    const last = own.reduce<SharedExpense | undefined>((a, e) => (!a || e.date > a.date ? e : a), undefined);
    if (!last) continue;
    const written = new Set(own.map((e) => e.date));
    for (let n = 1; n <= 520; n++) {
      const date = ruleDate(r.startDate, r.frequency, n);
      if (date > until) break;
      if (date <= today || date < r.nextDate || written.has(date)) continue;
      out.push({ ...last, id: upcomingExpenseId(r.id, date), date });
    }
  }
  return out;
}

/**
 * How my part of a shared movement looks in my own finances (migration
 * 0035): an expense, an income, or a saving put aside or taken out (Ahorro,
 * the way the + writes them).
 */
function personal(e: SharedExpense): Pick<Draft, 'type' | 'savings' | 'savingsOut'> {
  switch (e.kind) {
    case 'income': return { type: 'income' };
    case 'saving': return { type: 'expense', savings: true };
    case 'withdrawal': return { type: 'expense', savings: true, savingsOut: true };
    default: return { type: 'expense' };
  }
}

/** What the account says this user's transactions should be (before currency and merging). */
export function drafts(group: SharedGroup, ctx: Pick<EffectContext, 'nameOf' | 'texts' | 'money'> & Partial<Pick<EffectContext, 'now' | 'today'>>): Draft[] {
  const me = group.meId;
  // Like the + sheet: what's dated later stays pending until its day comes.
  const today = ctx.today ?? ctx.now?.slice(0, 10) ?? '9999-12-31';
  const done = (e: SharedExpense) => (e.date > today ? 'pending' as const : 'paid' as const);
  const out: Draft[] = [];
  const coveredBy = new Map<string, Set<string>>();
  const covered = (payer: string) => {
    let set = coveredBy.get(payer);
    if (!set) {
      set = coveredDebts(group, payer);
      coveredBy.set(payer, set);
    }
    return set;
  };
  // The same question from the other side, to the peso: of what each one
  // owes me for an expense I paid, what's settled and what's still pending.
  const owedBy = new Map<string, Map<string, Receivable>>();
  const owedFor = (debtor: string, expenseId: string) => {
    let map = owedBy.get(debtor);
    if (!map) {
      map = receivables(group, debtor);
      owedBy.set(debtor, map);
    }
    return map.get(expenseId);
  };

  // Upcoming copies of repeating movements: all still to pay or collect.
  const coming = group.recurring.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(today) ? upcoming(group, today) : [];
  const future = new Set(coming.map((e) => e.id));
  const owed = (debtor: string, e: SharedExpense, amount: number): Receivable | undefined =>
    future.has(e.id) ? { offset: 0, paid: 0, pending: amount } : owedFor(debtor, e.id);

  // What each one paid me in money that went to my part of something they
  // received: that money is already my income below, not a reimbursement.
  const cashForMine = new Map<string, number>();

  for (const e of [...group.expenses, ...coming]) {
    // What the account's own fund paid or received touches nobody's finances.
    if (e.paidBy === null) continue;
    const payer = e.paidBy;
    const mine = e.splits.find((s) => s.memberId === me)?.amount ?? 0;
    const base = { sharedGroupId: group.id, sharedExpenseId: e.id, date: e.date, currency: e.currency };
    const look = personal(e);
    const share = {
      ...base, ...look, concept: e.concept, notes: ctx.texts.shareNote(group.name, ctx.money(e.amount, e.currency)),
      sharedKind: 'share' as const, sharedSettlementId: undefined, categoryKey: e.categoryKey, categoryName: e.categoryName,
    };

    if (kindSign(e.kind) < 0) {
      // An income (or savings taken out) that reached `payer`: my part is
      // mine once they hand it over (or it's evened out with what I owe them).
      if (mine <= 0) continue;
      if (payer === me) {
        out.push({ ...share, id: shareTxId(e.id, me), status: done(e), original: mine });
        continue;
      }
      const r = owed(payer, e, mine);
      const settled = r ? r.offset + r.paid : 0;
      const pending = r ? r.pending : mine;
      const key = `${payer} ${e.currency}`;
      cashForMine.set(key, (cashForMine.get(key) ?? 0) + (r?.paid ?? 0));
      if (settled > 0) out.push({ ...share, id: shareTxId(e.id, me), status: 'paid', original: settled });
      if (pending > 0) out.push({ ...share, id: dueTxId(e.id, me), status: 'pending', original: pending });
      continue;
    }

    if (mine > 0) {
      out.push({
        ...share,
        id: shareTxId(e.id, me),
        status: payer === me ? done(e) : !future.has(e.id) && covered(payer).has(e.id) ? 'paid' : 'pending',
        original: mine,
      });
    }
    const lent = payer === me ? e.amount - mine : 0;
    if (lent > 0) {
      out.push({
        ...base,
        id: lentTxId(e.id, me),
        type: 'expense',
        concept: ctx.texts.lentConcept(e.concept),
        status: done(e),
        notes: ctx.texts.lentNote(group.name),
        sharedKind: 'lent',
        sharedSettlementId: undefined,
        // What I put in for the others is not my saving.
        categoryKey: look.savings ? null : e.categoryKey,
        categoryName: look.savings ? null : e.categoryName,
        original: lent,
      });
      for (const s of e.splits) {
        if (s.memberId === me || s.amount <= 0) continue;
        const r = owed(s.memberId, e, s.amount);
        if (!r) continue;
        const name = ctx.nameOf(group, s.memberId);
        const back = { ...base, type: 'income' as const, sharedKind: 'reimbursement' as const, sharedSettlementId: undefined, categoryKey: null };
        if (r.offset > 0) {
          out.push({
            ...back,
            id: offsetTxId(e.id, s.memberId),
            concept: ctx.texts.offsetConcept(name, e.concept),
            status: 'paid',
            notes: ctx.texts.offsetNote(group.name),
            original: r.offset,
          });
        }
        if (r.pending > 0) {
          out.push({
            ...back,
            id: dueTxId(e.id, s.memberId),
            concept: ctx.texts.dueConcept(name, e.concept),
            status: 'pending',
            notes: ctx.texts.dueNote(group.name),
            original: r.pending,
          });
        }
      }
    }
  }

  // A real one that was an upcoming copy until its day: same row ids, but
  // for the copy's id (reconcileShared keeps what I set on the copy).
  const was = new Map(group.expenses.filter((e) => e.recurringId).map((e) => [e.id, upcomingExpenseId(e.recurringId!, e.date)]));
  for (const d of out) {
    const alias = d.sharedExpenseId ? was.get(d.sharedExpenseId) : undefined;
    if (alias) d.alias = d.id.replace(d.sharedExpenseId!, alias);
  }

  // Oldest payments first: the part that was my income above isn't counted again.
  const usedFor = new Map<string, number>();
  const oldestFirst = [...group.settlements].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  for (const s of oldestFirst) {
    const key = `${s.from} ${s.currency}`;
    const left = cashForMine.get(key) ?? 0;
    if (s.to !== me || left <= 0) continue;
    const used = Math.min(s.amount, left);
    cashForMine.set(key, left - used);
    usedFor.set(s.id, used);
  }
  for (const s of group.settlements) {
    if (s.to !== me) continue;
    const used = usedFor.get(s.id) ?? 0;
    if (s.amount - used <= 0) continue;
    out.push({
      id: reimbursementTxId(s.id),
      type: 'income',
      concept: ctx.texts.reimbursementConcept(ctx.nameOf(group, s.from)),
      date: s.date,
      status: 'paid',
      notes: ctx.texts.reimbursementNote(group.name),
      sharedKind: 'reimbursement',
      sharedGroupId: group.id,
      sharedExpenseId: undefined,
      sharedSettlementId: s.id,
      categoryKey: null,
      original: s.amount - used,
      currency: s.currency,
    });
  }
  return out;
}

/** The amount in the main currency. A rate already saved on the row is kept: amounts never move afterwards. */
function money(d: Draft, existing: Transaction | undefined, ctx: EffectContext):
  Pick<Transaction, 'amount' | 'currency' | 'originalAmount' | 'fxRate'> | null {
  // The account counts in cents for dollars and the like (shared/money.ts);
  // my own transactions count in whole units of my main currency.
  const units = toUnits(d.original, d.currency);
  if (d.currency === ctx.mainCurrency) {
    return { amount: Math.round(units), currency: undefined, originalAmount: undefined, fxRate: undefined };
  }
  if (existing && existing.currency === d.currency && existing.originalAmount === units && existing.fxRate) {
    return { amount: existing.amount, currency: existing.currency, originalAmount: existing.originalAmount, fxRate: existing.fxRate };
  }
  const rate = ctx.rate(d.currency);
  if (!rate) return null;
  return { amount: Math.round(units * rate), currency: d.currency, originalAmount: units, fxRate: rate };
}

const COMPARED: Array<keyof Transaction> = [
  'type', 'concept', 'date', 'status', 'notes', 'amount', 'currency', 'originalAmount', 'fxRate',
  'sharedKind', 'sharedGroupId', 'sharedExpenseId', 'sharedSettlementId', 'savingsOut',
];

function clean<T extends object>(o: T): T {
  for (const k of Object.keys(o) as Array<keyof T>) if (o[k] === undefined) delete o[k];
  return o;
}

/**
 * What to write and delete locally so this user's transactions match the
 * accounts in `groups` (only accounts this user is active in: leaving one
 * keeps its transactions as history).
 *
 * What the user set on their own row is kept: category, method, time,
 * reminder, the period they moved it to, and a "paid" they marked by hand
 * (the account only ever turns pending into paid, never back).
 * Ids with a deletion tombstone are never written again.
 */
export function reconcileShared(
  groups: SharedGroup[],
  existing: Transaction[],
  tombstoned: Set<string>,
  ctx: EffectContext,
): { put: Transaction[]; del: string[] } {
  const byId = new Map(existing.map((t) => [t.id, t]));
  const wanted = new Set<string>();
  const put: Transaction[] = [];

  for (const g of groups) {
    for (const d of drafts(g, ctx)) {
      wanted.add(d.id);
      if (tombstoned.has(d.id)) continue;
      const prev = byId.get(d.id) ?? (d.alias ? byId.get(d.alias) : undefined);
      const amount = money(d, prev, ctx);
      if (!amount) continue; // no rate yet: next sync
      const { categoryKey, categoryName, savings, original: _o, currency: _c, alias: _a, ...fields } = d;
      void _o; void _c; void _a;
      if (!prev) {
        put.push(clean({
          ...fields,
          ...amount,
          categoryId: savings ? SAVINGS_CATEGORY_ID : categoryKey ? ctx.categoryIdFor(categoryKey, categoryName, fields.type) : null,
          paymentMethodId: null,
          quincenaKey: null,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        } as Transaction));
        continue;
      }
      const next = clean({
        ...prev,
        ...fields,
        ...amount,
        status: prev.status === 'paid' || prev.status === 'cancelled' ? prev.status : fields.status,
      } as Transaction);
      if (next.id !== prev.id || COMPARED.some((k) => next[k] !== prev[k])) put.push({ ...next, updatedAt: ctx.now });
    }
  }

  const groupIds = new Set(groups.map((g) => g.id));
  const del = existing
    .filter((t) => t.sharedGroupId && groupIds.has(t.sharedGroupId) && !wanted.has(t.id))
    .map((t) => t.id);
  return { put, del };
}
