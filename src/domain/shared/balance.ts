/**
 * Who owes whom (COMPARTIDAS.md, "Saldos").
 *
 * Between `a` and `b`, from a's side:
 *   Σ(b's share of what a paid) − Σ(a's share of what b paid)
 *   − payments from b to a + payments from a to b.
 * Positive: b owes a. Negative: a owes b.
 *
 * Same formula as shared_pair() in migration 0022, which is what the
 * server checks before letting someone settle or leave.
 */
import type { SharedExpense, SharedGroup, SharedSettlement } from './types';

function shareOf(e: SharedExpense, memberId: string): number {
  return e.splits.find((s) => s.memberId === memberId)?.amount ?? 0;
}

export function pairBalance(
  group: Pick<SharedGroup, 'expenses' | 'settlements'>,
  a: string,
  b: string,
): number {
  if (a === b) return 0;
  let v = 0;
  for (const e of group.expenses) {
    if (e.paidBy === a) v += shareOf(e, b);
    if (e.paidBy === b) v -= shareOf(e, a);
  }
  for (const s of group.settlements) {
    if (s.from === b && s.to === a) v -= s.amount;
    if (s.from === a && s.to === b) v += s.amount;
  }
  return v;
}

/** The other members (every status: someone who left can still be owed). */
export function others(group: SharedGroup): string[] {
  return group.members.filter((m) => m.id !== group.meId).map((m) => m.id);
}

/** Per person, from my side: positive = they owe me. Only people with a balance or still in the account. */
export function myBalances(group: SharedGroup): Array<{ memberId: string; amount: number }> {
  return group.members
    .filter((m) => m.id !== group.meId)
    .map((m) => ({ memberId: m.id, amount: pairBalance(group, group.meId, m.id) }))
    .filter((b) => b.amount !== 0 || group.members.find((m) => m.id === b.memberId)?.status !== 'left');
}

/** My net in the account: what I'm owed minus what I owe. */
export function groupNet(group: SharedGroup): number {
  return others(group).reduce((acc, id) => acc + pairBalance(group, group.meId, id), 0);
}

/**
 * The totals for Inicio and the list: what you're owed and what you owe,
 * added up separately per person — never netted across accounts, so a debt
 * in one doesn't hide behind a credit in another.
 * `convert` takes an amount in a group's currency to the main one.
 */
export function totals(
  groups: SharedGroup[],
  convert: (amount: number, currency: string) => number = (x) => x,
): { owed: number; owe: number } {
  let owed = 0;
  let owe = 0;
  for (const g of groups) {
    for (const id of others(g)) {
      const v = pairBalance(g, g.meId, id);
      if (v > 0) owed += convert(v, g.currency);
      else if (v < 0) owe += convert(-v, g.currency);
    }
  }
  return { owed, owe };
}

/** Leaving is only allowed with every balance at zero (the server checks it too). */
export function canLeave(group: SharedGroup): boolean {
  return others(group).every((id) => pairBalance(group, group.meId, id) === 0);
}

/**
 * Of what I owe `payer` (my shares of what they paid), which expenses are
 * already covered by what's gone the other way: oldest first, an expense
 * only counts once it's covered in full ("cuando el pago cubre todo").
 * That's what turns my pending transaction into a paid one.
 */
export function coveredDebts(
  group: Pick<SharedGroup, 'expenses' | 'settlements' | 'meId'>,
  payer: string,
): Set<string> {
  const me = group.meId;
  // Everything that has gone from me to them, in their favour of my debts:
  // what I paid them, plus what they owe me for things I paid, minus what
  // they already paid me back.
  let credit = 0;
  for (const s of group.settlements) {
    if (s.from === me && s.to === payer) credit += s.amount;
    if (s.from === payer && s.to === me) credit -= s.amount;
  }
  for (const e of group.expenses) if (e.paidBy === me) credit += shareOf(e, payer);

  const debts = group.expenses
    .filter((e) => e.paidBy === payer && shareOf(e, me) > 0)
    .sort(byDateThenCreated);
  const covered = new Set<string>();
  for (const e of debts) {
    const mine = shareOf(e, me);
    if (credit < mine) break;
    credit -= mine;
    covered.add(e.id);
  }
  return covered;
}

export function byDateThenCreated(
  a: Pick<SharedExpense, 'date' | 'createdAt' | 'id'>,
  b: Pick<SharedExpense, 'date' | 'createdAt' | 'id'>,
): number {
  return a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

/** Expenses and payments together, newest first, for the account's list. */
export function timeline(group: SharedGroup): Array<
  { kind: 'expense'; item: SharedExpense } | { kind: 'settlement'; item: SharedSettlement }
> {
  const items = [
    ...group.expenses.map((item) => ({ kind: 'expense' as const, item })),
    ...group.settlements.map((item) => ({ kind: 'settlement' as const, item })),
  ];
  return items.sort((x, y) => byDateThenCreated(y.item, x.item));
}

export interface Receivable {
  /** Part of their share settled by what I owe them (they paid things of mine). */
  offset: number;
  /** Part they already paid me in money (the payment itself is its own row). */
  paid: number;
  /** What they still owe me for it. */
  pending: number;
}

/**
 * For each expense I paid where `debtor` has a share: how much of their
 * share is settled and how. Oldest first, partially (unlike coveredDebts:
 * money owed is counted to the peso). What I owe them for things they
 * paid settles it first, then what they paid me in money.
 */
export function receivables(
  group: Pick<SharedGroup, 'expenses' | 'settlements' | 'meId'>,
  debtor: string,
): Map<string, Receivable> {
  const me = group.meId;
  let iPaidThem = 0;
  let theyPaidMe = 0;
  for (const s of group.settlements) {
    if (s.from === me && s.to === debtor) iPaidThem += s.amount;
    if (s.from === debtor && s.to === me) theyPaidMe += s.amount;
  }
  let mineOfTheirs = 0;
  for (const e of group.expenses) if (e.paidBy === debtor) mineOfTheirs += shareOf(e, me);
  // What I paid them in money goes to my debts with them first.
  let offsetLeft = Math.max(0, mineOfTheirs - iPaidThem);
  let cashLeft = theyPaidMe;

  const out = new Map<string, Receivable>();
  const owed = group.expenses
    .filter((e) => e.paidBy === me && shareOf(e, debtor) > 0)
    .sort(byDateThenCreated);
  for (const e of owed) {
    let left = shareOf(e, debtor);
    const offset = Math.min(left, offsetLeft);
    offsetLeft -= offset;
    left -= offset;
    const paid = Math.min(left, cashLeft);
    cashLeft -= paid;
    left -= paid;
    out.set(e.id, { offset, paid, pending: left });
  }
  return out;
}
