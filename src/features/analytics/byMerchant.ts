import { normalizeText } from '@/domain/nlp/numbers';
import type { Transaction } from '@/domain/types';

export interface MerchantTotal {
  name: string;
  amount: number;
  count: number;
}

/** What the bank SMS reader writes when there's no merchant: not a place. */
const GENERIC = new Set(['pago qr', 'transferencia', 'retiro']);

const keyOf = (concept: string) => normalizeText(concept).replace(/\s+/g, ' ').trim();

/**
 * Spending per merchant, for "Dónde más gastas": the concept is the
 * merchant (bankSms.ts writes it from the SMS). Same rules as the category
 * card. A name that starts with another one, word by word, is its branch:
 * "Exito Laureles" goes into "Exito" when both exist, but only in the same
 * category: "Uber Eats" (food) is not a branch of "Uber" (transport).
 */
export function spendByMerchant(transactions: Transaction[]): MerchantTotal[] {
  return merchantGroups(transactions).map(({ name, amount, count }) => ({ name, amount, count }));
}

/** Same as spendByMerchant, with each merchant's movements (its detail sheet). */
export function merchantGroups(transactions: Transaction[]): Array<MerchantTotal & { transactions: Transaction[] }> {
  const map = new Map<string, MerchantTotal & { transactions: Transaction[] }>();
  // The category of each name; undefined once its spending has two.
  const cats = new Map<string, string | null | undefined>();
  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.status === 'cancelled' || tx.savingsOut) continue;
    const key = keyOf(tx.concept);
    if (!key || GENERIC.has(key)) continue;
    const cur = map.get(key) ?? { name: tx.concept.trim(), amount: 0, count: 0, transactions: [] };
    cur.amount += tx.amount;
    cur.count += 1;
    cur.transactions.push(tx);
    cats.set(key, map.has(key) && cats.get(key) !== tx.categoryId ? undefined : tx.categoryId);
    map.set(key, cur);
  }
  // Shortest first, so a branch finds its chain already in place.
  const keys = [...map.keys()].sort((a, b) => a.length - b.length);
  for (const key of keys) {
    const parent = keys.find((k) => k.length < key.length && key.startsWith(`${k} `) && map.has(k)
      && cats.get(k) !== undefined && cats.get(k) === cats.get(key));
    if (!parent) continue;
    const p = map.get(parent)!;
    const c = map.get(key)!;
    p.amount += c.amount;
    p.count += c.count;
    p.transactions.push(...c.transactions);
    map.delete(key);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}
