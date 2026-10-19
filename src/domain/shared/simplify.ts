/**
 * "Simplificar deudas" (COMPARTIDAS.md; migration 0032): instead of every
 * pair settling what they owe each other, the fewest payments that leave
 * everyone at zero, like Splitwise.
 *
 * Each member's net per currency (what they paid for others and sent,
 * minus their shares and what they received) is the sum of their pair
 * balances, so it never changes when debts are simplified; only who pays
 * whom does. Greedy: the one who owes the most pays the one owed the most,
 * as much as one of them can, until nobody owes anything. Each payment
 * leaves at least one of them at zero, so there are at most members − 1.
 * Amounts are integers in the currency's smallest unit (shared/money.ts),
 * so cents and whole pesos come out exact. Currencies never mix.
 */
import { groupCurrencies, groupNets } from './balance';
import { scaleOf } from './money';
import { kindSign, type SharedGroup } from './types';

export interface Transfer {
  /** Member ids: `from` pays `to`. */
  from: string;
  to: string;
  amount: number;
}

type Money = Pick<SharedGroup, 'expenses' | 'settlements'>;

/** Each member's net in `currency`: positive = the others owe them, negative = they owe. */
export function memberNets(group: Money, currency: string): Map<string, number> {
  const nets = new Map<string, number>();
  const add = (id: string, v: number) => nets.set(id, (nets.get(id) ?? 0) + v);
  for (const e of group.expenses) {
    // The account's own fund owes and is owed nothing (migration 0035).
    if (e.currency !== currency || e.paidBy === null) continue;
    const sign = kindSign(e.kind);
    for (const s of e.splits) {
      add(e.paidBy, sign * s.amount);
      add(s.memberId, -sign * s.amount);
    }
  }
  for (const s of group.settlements) {
    if (s.currency !== currency) continue;
    add(s.from, s.amount);
    add(s.to, -s.amount);
  }
  return nets;
}

/** The fewest payments that settle these nets (they add up to zero). */
export function simplify(nets: Map<string, number>): Transfer[] {
  const side = (sign: 1 | -1) => [...nets]
    .filter(([, v]) => v * sign > 0)
    .map(([id, v]) => ({ id, left: Math.abs(v) }));
  const creditors = side(1);
  const debtors = side(-1);
  // Largest first; ties by id so every device proposes the same payments.
  const biggest = (xs: Array<{ id: string; left: number }>) =>
    xs.reduce<{ id: string; left: number } | null>(
      (best, x) => (x.left > 0 && (!best || x.left > best.left || (x.left === best.left && x.id < best.id)) ? x : best),
      null,
    );
  const out: Transfer[] = [];
  for (;;) {
    const c = biggest(creditors);
    const d = biggest(debtors);
    if (!c || !d) break;
    const amount = Math.min(c.left, d.left);
    out.push({ from: d.id, to: c.id, amount });
    c.left -= amount;
    d.left -= amount;
  }
  return out;
}

type OneCurrency = Partial<Pick<SharedGroup, 'currency' | 'simplifyDebts' | 'settleCurrency' | 'settleRates'>>;

/**
 * "Todo en una moneda" (migration 0033): the currency everything is settled
 * in, or null when each currency goes apart. Only with the account simplified.
 */
export function oneCurrency(group: OneCurrency): string | null {
  return group.simplifyDebts && group.settleCurrency ? group.settleCurrency : null;
}

/** The currencies folded into the single one: it and every one with a fixed rate. */
function folded(group: Money & OneCurrency, one: string): string[] {
  return groupCurrencies(group).filter((c) => c === one || (group.settleRates?.[c] ?? 0) > 0);
}

/** Currencies of the account still without a fixed rate (they stay apart until it gets one). */
export function missingRates(group: Money & OneCurrency): string[] {
  const one = oneCurrency(group);
  if (!one) return [];
  return groupCurrencies(group).filter((c) => c !== one && !((group.settleRates?.[c] ?? 0) > 0));
}

/**
 * Each member's net in the single currency: their net in every currency,
 * converted at the fixed rate and rounded to its smallest unit, like the
 * server's shared_net_in(). Rounding can leave the sum a few units off
 * zero; for the suggested payments that remainder goes to the largest
 * balance, so they still close exactly (the server allows that margin).
 */
export function convertedNets(group: Money & OneCurrency, one: string, balanced = true): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of folded(group, one)) {
    const rate = c === one ? 1 : group.settleRates![c]!;
    for (const [id, v] of memberNets(group, c)) {
      out.set(id, (out.get(id) ?? 0) + Math.round((v / scaleOf(c)) * rate * scaleOf(one)));
    }
  }
  if (balanced) {
    const rest = [...out.values()].reduce((a, b) => a + b, 0);
    if (rest !== 0) {
      const [top] = [...out].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]) || (a[0] < b[0] ? -1 : 1));
      if (top) out.set(top[0], top[1] - rest);
    }
  }
  return out;
}

/** The simplified payments of the account, per currency (its own first), or all in one. */
export function simplifiedTransfers(
  group: Money & OneCurrency,
): Array<Transfer & { currency: string }> {
  const one = oneCurrency(group);
  const apart = one ? missingRates(group) : groupCurrencies(group);
  return [
    ...(one ? simplify(convertedNets(group, one)).map((t) => ({ ...t, currency: one })) : []),
    ...apart.flatMap((currency) => simplify(memberNets(group, currency)).map((t) => ({ ...t, currency }))),
  ];
}

/**
 * My net for the header: in the single currency when the account uses one
 * (plus any currency still without a rate), else per currency as always.
 */
export function myNets(group: SharedGroup): Array<{ currency: string; amount: number }> {
  const one = oneCurrency(group);
  if (!one) return groupNets(group);
  const mine = convertedNets(group, one, false).get(group.meId) ?? 0;
  const apart = missingRates(group)
    .map((currency) => ({ currency, amount: memberNets(group, currency).get(group.meId) ?? 0 }));
  return [{ currency: one, amount: mine }, ...apart].filter((n) => n.amount !== 0);
}

/**
 * Between `a` and `b` in `currency`, from a's side, in the simplified
 * account: positive = b pays a, negative = a pays b (same sign as pairBalance).
 */
export function simplifiedPair(group: Money & OneCurrency, a: string, b: string, currency: string): number {
  let v = 0;
  const nets = oneCurrency(group) === currency ? convertedNets(group, currency) : memberNets(group, currency);
  for (const t of simplify(nets)) {
    if (t.from === b && t.to === a) v += t.amount;
    if (t.from === a && t.to === b) v -= t.amount;
  }
  return v;
}

/** In a simplified account, leaving only needs my net at zero in every currency (migration 0032). */
export function canLeaveSimplified(group: SharedGroup): boolean {
  const one = oneCurrency(group);
  if (one) {
    // In one currency: the converted total at zero, give or take the
    // rounding of each currency (shared_leave in migration 0033).
    const mine = convertedNets(group, one, false).get(group.meId) ?? 0;
    return Math.abs(mine) <= groupCurrencies(group).length * group.members.length
      && missingRates(group).every((c) => (memberNets(group, c).get(group.meId) ?? 0) === 0);
  }
  return groupCurrencies(group).every((c) => (memberNets(group, c).get(group.meId) ?? 0) === 0);
}
