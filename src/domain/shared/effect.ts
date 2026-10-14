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
import type { Transaction } from '../types';
import { coveredDebts, receivables, type Receivable } from './balance';
import { toUnits } from './money';
import type { SharedGroup } from './types';

export interface EffectContext {
  /** The user's main currency. */
  mainCurrency: string;
  /** Units of the main currency per unit of `currency`; null if not known yet. */
  rate: (currency: string) => number | null;
  /** The user's own category for a shared expense's key and category name (null = none). */
  categoryIdFor: (key: string, name?: string | null) => string | null;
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
}

export const shareTxId = (expenseId: string, memberId: string) => `shared:${expenseId}:${memberId}`;
export const lentTxId = (expenseId: string, memberId: string) => `shared:${expenseId}:${memberId}:lent`;
export const reimbursementTxId = (settlementId: string) => `shared-pay:${settlementId}`;
export const dueTxId = (expenseId: string, memberId: string) => `shared:${expenseId}:${memberId}:due`;
export const offsetTxId = (expenseId: string, memberId: string) => `shared:${expenseId}:${memberId}:offset`;

type Draft = Pick<Transaction,
  'id' | 'type' | 'concept' | 'date' | 'status' | 'notes' | 'sharedKind' | 'sharedGroupId' | 'sharedExpenseId' | 'sharedSettlementId'
> & { categoryKey: string | null; categoryName?: string | null; original: number; currency: string };

/** What the account says this user's transactions should be (before currency and merging). */
export function drafts(group: SharedGroup, ctx: Pick<EffectContext, 'nameOf' | 'texts' | 'money'>): Draft[] {
  const me = group.meId;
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

  for (const e of group.expenses) {
    const mine = e.splits.find((s) => s.memberId === me)?.amount ?? 0;
    const base = { sharedGroupId: group.id, sharedExpenseId: e.id, date: e.date, currency: e.currency };
    if (mine > 0) {
      out.push({
        ...base,
        id: shareTxId(e.id, me),
        type: 'expense',
        concept: e.concept,
        status: e.paidBy === me || covered(e.paidBy).has(e.id) ? 'paid' : 'pending',
        notes: ctx.texts.shareNote(group.name, ctx.money(e.amount, e.currency)),
        sharedKind: 'share',
        sharedSettlementId: undefined,
        categoryKey: e.categoryKey,
        categoryName: e.categoryName,
        original: mine,
      });
    }
    const lent = e.paidBy === me ? e.amount - mine : 0;
    if (lent > 0) {
      out.push({
        ...base,
        id: lentTxId(e.id, me),
        type: 'expense',
        concept: ctx.texts.lentConcept(e.concept),
        status: 'paid',
        notes: ctx.texts.lentNote(group.name),
        sharedKind: 'lent',
        sharedSettlementId: undefined,
        categoryKey: e.categoryKey,
        categoryName: e.categoryName,
        original: lent,
      });
      for (const s of e.splits) {
        if (s.memberId === me || s.amount <= 0) continue;
        const r = owedFor(s.memberId, e.id);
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

  for (const s of group.settlements) {
    if (s.to !== me) continue;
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
      original: s.amount,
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
  'sharedKind', 'sharedGroupId', 'sharedExpenseId', 'sharedSettlementId',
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
      const prev = byId.get(d.id);
      const amount = money(d, prev, ctx);
      if (!amount) continue; // no rate yet: next sync
      const { categoryKey, categoryName, original: _o, currency: _c, ...fields } = d;
      void _o; void _c;
      if (!prev) {
        put.push(clean({
          ...fields,
          ...amount,
          categoryId: categoryKey ? ctx.categoryIdFor(categoryKey, categoryName) : null,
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
      if (COMPARED.some((k) => next[k] !== prev[k])) put.push({ ...next, updatedAt: ctx.now });
    }
  }

  const groupIds = new Set(groups.map((g) => g.id));
  const del = existing
    .filter((t) => t.sharedGroupId && groupIds.has(t.sharedGroupId) && !wanted.has(t.id))
    .map((t) => t.id);
  return { put, del };
}
