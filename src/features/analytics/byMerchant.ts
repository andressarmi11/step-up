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
 * "Exito Laureles" goes into "Exito" when both exist.
 */
export function spendByMerchant(transactions: Transaction[]): MerchantTotal[] {
  const map = new Map<string, MerchantTotal>();
  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.status === 'cancelled' || tx.savingsOut) continue;
    const key = keyOf(tx.concept);
    if (!key || GENERIC.has(key)) continue;
    const cur = map.get(key) ?? { name: tx.concept.trim(), amount: 0, count: 0 };
    cur.amount += tx.amount;
    cur.count += 1;
    map.set(key, cur);
  }
  // Shortest first, so a branch finds its chain already in place.
  const keys = [...map.keys()].sort((a, b) => a.length - b.length);
  for (const key of keys) {
    const parent = keys.find((k) => k.length < key.length && key.startsWith(`${k} `) && map.has(k));
    if (!parent) continue;
    const p = map.get(parent)!;
    const c = map.get(key)!;
    p.amount += c.amount;
    p.count += c.count;
    map.delete(key);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}
