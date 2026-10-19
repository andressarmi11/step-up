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
import { groupCurrencies } from './balance';
import type { SharedGroup } from './types';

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
    if (e.currency !== currency) continue;
    for (const s of e.splits) {
      add(e.paidBy, s.amount);
      add(s.memberId, -s.amount);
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

/** The simplified payments of the account, per currency (its own first). */
export function simplifiedTransfers(
  group: Money & Partial<Pick<SharedGroup, 'currency'>>,
): Array<Transfer & { currency: string }> {
  return groupCurrencies(group).flatMap((currency) =>
    simplify(memberNets(group, currency)).map((t) => ({ ...t, currency })));
}

/**
 * Between `a` and `b` in `currency`, from a's side, in the simplified
 * account: positive = b pays a, negative = a pays b (same sign as pairBalance).
 */
export function simplifiedPair(group: Money, a: string, b: string, currency: string): number {
  let v = 0;
  for (const t of simplify(memberNets(group, currency))) {
    if (t.from === b && t.to === a) v += t.amount;
    if (t.from === a && t.to === b) v -= t.amount;
  }
  return v;
}

/** In a simplified account, leaving only needs my net at zero in every currency (migration 0032). */
export function canLeaveSimplified(group: SharedGroup): boolean {
  return groupCurrencies(group).every((c) => (memberNets(group, c).get(group.meId) ?? 0) === 0);
}
