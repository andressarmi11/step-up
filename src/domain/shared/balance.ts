/**
 * Who owes whom (COMPARTIDAS.md, "Saldos").
 *
 * Between `a` and `b`, from a's side:
 *   Σ(b's share of what a paid) − Σ(a's share of what b paid)
 *   − payments from b to a + payments from a to b.
 * Positive: b owes a. Negative: a owes b.
 *
 * Same formula as shared_pair() in migration 0029, which is what the
 * server checks before letting someone settle or leave.
 *
 * Since 1.27.0 an expense stays in the currency it was typed in (20 USD
 * split in two is 10 USD each), so balances are per currency: "te debe
 * 10 USD y 50.000 COP", each settled on its own. Pass `currency` to get one;
 * without it every amount is added as is (only right with one currency).
 */
import { kindSign, type SharedExpense, type SharedGroup, type SharedSettlement } from './types';

function shareOf(e: SharedExpense, memberId: string): number {
  return e.paidBy === null ? 0 : e.splits.find((s) => s.memberId === memberId)?.amount ?? 0;
}

/**
 * Since migration 0035 a movement can also be an income or money taken out
 * of savings: it reached whoever received it, so the debt runs the other
 * way (they owe the others their part). The ones the account's own fund
 * paid or received (paidBy null) touch nobody's balance.
 */
const out = (e: SharedExpense) => kindSign(e.kind) > 0;

type Money = Pick<SharedGroup, 'expenses' | 'settlements'>;

/** Only what's in `currency` (everything when it's undefined). */
function inCurrency<G extends Money>(group: G, currency: string | undefined): G {
  if (currency === undefined) return group;
  return {
    ...group,
    expenses: group.expenses.filter((e) => e.currency === currency),
    settlements: group.settlements.filter((s) => s.currency === currency),
  };
}

/** The currencies in the account: its own first, then the others its expenses or payments use. */
export function groupCurrencies(group: Money & Partial<Pick<SharedGroup, 'currency'>>): string[] {
  const all = [
    ...(group.currency ? [group.currency] : []),
    ...group.expenses.map((e) => e.currency),
    ...group.settlements.map((s) => s.currency),
  ];
  return [...new Set(all)];
}

export function pairBalance(group: Money, a: string, b: string, currency?: string): number {
  if (a === b) return 0;
  const g = inCurrency(group, currency);
  let v = 0;
  for (const e of g.expenses) {
    const sign = kindSign(e.kind);
    if (e.paidBy === a) v += sign * shareOf(e, b);
    if (e.paidBy === b) v -= sign * shareOf(e, a);
  }
  for (const s of g.settlements) {
    if (s.from === b && s.to === a) v -= s.amount;
    if (s.from === a && s.to === b) v += s.amount;
  }
  return v;
}

/** The other members (every status: someone who left can still be owed). */
export function others(group: SharedGroup): string[] {
  return group.members.filter((m) => m.id !== group.meId).map((m) => m.id);
}

/**
 * Per person and currency, from my side: positive = they owe me. A row per
 * currency with a balance; someone still in the account and fully settled
 * gets one row at zero in the account's currency.
 */
export function myBalances(group: SharedGroup): Array<{ memberId: string; currency: string; amount: number }> {
  const curs = groupCurrencies(group);
  return group.members
    .filter((m) => m.id !== group.meId)
    .flatMap((m) => {
      const rows = curs
        .map((currency) => ({ memberId: m.id, currency, amount: pairBalance(group, group.meId, m.id, currency) }))
        .filter((b) => b.amount !== 0);
      return rows.length || m.status === 'left' ? rows : [{ memberId: m.id, currency: group.currency, amount: 0 }];
    });
}

/** My net in the account in one currency (the account's by default): what I'm owed minus what I owe. */
export function groupNet(group: SharedGroup, currency: string = group.currency): number {
  return others(group).reduce((acc, id) => acc + pairBalance(group, group.meId, id, currency), 0);
}

/** My net per currency, only the ones not at zero (the account's first). */
export function groupNets(group: SharedGroup): Array<{ currency: string; amount: number }> {
  return groupCurrencies(group)
    .map((currency) => ({ currency, amount: groupNet(group, currency) }))
    .filter((n) => n.amount !== 0);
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
    for (const c of groupCurrencies(g)) {
      for (const id of others(g)) {
        const v = pairBalance(g, g.meId, id, c);
        if (v > 0) owed += convert(v, c);
        else if (v < 0) owe += convert(-v, c);
      }
    }
  }
  return { owed, owe };
}

/** Leaving is only allowed with every balance at zero, in every currency (the server checks it too). */
export function canLeave(group: SharedGroup): boolean {
  return groupCurrencies(group).every((c) => others(group).every((id) => pairBalance(group, group.meId, id, c) === 0));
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
  const covered = new Set<string>();
  for (const c of groupCurrencies(group)) {
    for (const id of coveredIn(inCurrency(group, c), payer)) covered.add(id);
  }
  return covered;
}

function coveredIn(
  group: Pick<SharedGroup, 'expenses' | 'settlements' | 'meId'>,
  payer: string,
): Set<string> {
  const me = group.meId;
  // Everything that has gone from me to them, in their favour of my debts:
  // what I paid them, plus what they owe me (for things I paid, and my part
  // of what they received), minus what they already paid me back.
  let credit = 0;
  for (const s of group.settlements) {
    if (s.from === me && s.to === payer) credit += s.amount;
    if (s.from === payer && s.to === me) credit -= s.amount;
  }
  for (const e of group.expenses) {
    if (e.paidBy === me && out(e)) credit += shareOf(e, payer);
    if (e.paidBy === payer && !out(e)) credit += shareOf(e, me);
  }

  // My debts with them: my part of what they paid, and their part of what
  // I received (that one has no transaction to mark, it only uses credit).
  const debts = group.expenses
    .filter((e) => (e.paidBy === payer && out(e) && shareOf(e, me) > 0) || (e.paidBy === me && !out(e) && shareOf(e, payer) > 0))
    .sort(byDateThenCreated);
  const covered = new Set<string>();
  for (const e of debts) {
    const mine = e.paidBy === payer ? shareOf(e, me) : shareOf(e, payer);
    if (credit < mine) break;
    credit -= mine;
    if (e.paidBy === payer) covered.add(e.id);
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
  const out = new Map<string, Receivable>();
  for (const c of groupCurrencies(group)) {
    for (const [id, r] of receivablesIn(inCurrency(group, c), debtor)) out.set(id, r);
  }
  return out;
}

function receivablesIn(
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
  // What I owe them: my part of what they paid, their part of what I received.
  let mineOfTheirs = 0;
  for (const e of group.expenses) {
    if (e.paidBy === debtor && out(e)) mineOfTheirs += shareOf(e, me);
    if (e.paidBy === me && !out(e)) mineOfTheirs += shareOf(e, debtor);
  }
  // What I paid them in money goes to my debts with them first.
  let offsetLeft = Math.max(0, mineOfTheirs - iPaidThem);
  let cashLeft = theyPaidMe;

  // What they owe me: their part of what I paid, my part of what they received.
  const result = new Map<string, Receivable>();
  const owed = group.expenses
    .filter((e) => (e.paidBy === me && out(e) && shareOf(e, debtor) > 0) || (e.paidBy === debtor && !out(e) && shareOf(e, me) > 0))
    .sort(byDateThenCreated);
  for (const e of owed) {
    let left = e.paidBy === me ? shareOf(e, debtor) : shareOf(e, me);
    const offset = Math.min(left, offsetLeft);
    offsetLeft -= offset;
    left -= offset;
    const paid = Math.min(left, cashLeft);
    cashLeft -= paid;
    left -= paid;
    result.set(e.id, { offset, paid, pending: left });
  }
  return result;
}

/**
 * The account's own fund (migration 0035), per currency: what came into it
 * minus what went out (expenses and savings paid by the account itself),
 * and of that, what it has put aside in savings.
 */
export function fundBalances(group: Pick<SharedGroup, 'expenses' | 'currency'>): Array<{ currency: string; amount: number; saved: number }> {
  const by = new Map<string, { amount: number; saved: number }>();
  for (const e of group.expenses) {
    if (e.paidBy !== null) continue;
    const row = by.get(e.currency) ?? { amount: 0, saved: 0 };
    row.amount -= kindSign(e.kind) * e.amount;
    if (e.kind === 'saving') row.saved += e.amount;
    if (e.kind === 'withdrawal') row.saved -= e.amount;
    by.set(e.currency, row);
  }
  return [...by].map(([currency, r]) => ({ currency, ...r }))
    .sort((a, b) => Number(b.currency === group.currency) - Number(a.currency === group.currency));
}
