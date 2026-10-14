/**
 * How a shared expense is divided (COMPARTIDAS.md §5 and "Saldos"):
 *  - equal: whole units each, the leftover spread one unit per person,
 *    whoever paid first (then the others in order);
 *  - pct: each percentage rounded to the peso, the leftover to the first;
 *  - exact: what was typed, as-is.
 * The order of `ids` is the order of the members on screen.
 */
import type { SplitMode } from './types';

function bump(out: Record<string, number>, id: string, by: number): void {
  out[id] = (out[id] ?? 0) + by;
}

export function initPct(ids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (ids.length === 0) return out;
  const base = Math.floor(100 / ids.length);
  for (const id of ids) out[id] = base;
  bump(out, ids[0]!, 100 - base * ids.length);
  return out;
}

/**
 * Round amounts each (thousands of pesos, or whole dollars when the amount
 * is in cents: `round` = 100), the rest on the last one.
 */
export function initExact(amount: number, ids: string[], round = 1000): Record<string, number> {
  const out: Record<string, number> = {};
  const n = ids.length;
  if (n === 0) return out;
  const base = Math.floor(amount / n / round) * round;
  for (const id of ids) out[id] = base;
  out[ids[n - 1]!] = amount - base * (n - 1);
  return out;
}

export function splitEqual(amount: number, ids: string[], payer: string): Record<string, number> {
  const out: Record<string, number> = {};
  const n = ids.length;
  if (n === 0) return out;
  const base = Math.floor(amount / n);
  for (const id of ids) out[id] = base;
  // The leftover is less than one unit per person: one each, payer first,
  // so nobody pays more than one unit over the rest (20 USD in three is
  // 7/7/6, not 8/6/6).
  const order = ids.includes(payer) ? [payer, ...ids.filter((id) => id !== payer)] : ids;
  for (let i = 0; i < amount - base * n; i++) bump(out, order[i]!, 1);
  return out;
}

export function splitPct(amount: number, ids: string[], pct: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  if (ids.length === 0) return out;
  let sum = 0;
  for (const id of ids) {
    const part = Math.round((amount * (pct[id] ?? 0)) / 100);
    out[id] = part;
    sum += part;
  }
  // Only when the percentages add up: otherwise the form isn't valid anyway
  // and a residue would hide by how much it's off.
  if (pctTotal(ids, pct) === 100) bump(out, ids[0]!, amount - sum);
  return out;
}

export function splitExact(ids: string[], exact: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of ids) out[id] = exact[id] ?? 0;
  return out;
}

export function computeShares(
  mode: SplitMode,
  amount: number,
  ids: string[],
  opts: { payer: string; pct: Record<string, number>; exact: Record<string, number> },
): Record<string, number> {
  if (mode === 'exact') return splitExact(ids, opts.exact);
  if (mode === 'pct') return splitPct(amount, ids, opts.pct);
  return splitEqual(amount, ids, opts.payer);
}

export function pctTotal(ids: string[], pct: Record<string, number>): number {
  return ids.reduce((a, id) => a + (pct[id] ?? 0), 0);
}

export type SplitStatus =
  | { kind: 'noAmount' }
  | { kind: 'noPeople' }
  | { kind: 'noConcept' }
  | { kind: 'pctMissing'; value: number }
  | { kind: 'pctOver'; value: number }
  | { kind: 'pctOk' }
  | { kind: 'exactMissing'; value: number }
  | { kind: 'exactOver'; value: number }
  | { kind: 'exactOk' }
  | { kind: 'each'; value: number };

export interface SplitCheck {
  valid: boolean;
  status: SplitStatus;
  /** How the status line is painted: neutral, a warning, or all good. */
  tone: 'muted' | 'warn' | 'ok';
}

/**
 * The live validation line under the split (prototype 1a): what's missing,
 * what's over, or that it adds up. Saving is only allowed when `valid`.
 */
export function checkSplit(input: {
  mode: SplitMode;
  amount: number;
  ids: string[];
  concept: string;
  pct: Record<string, number>;
  exact: Record<string, number>;
}): SplitCheck {
  const { mode, amount, ids, pct, exact } = input;
  const hasConcept = input.concept.trim().length > 0;
  let valid = amount > 0 && ids.length > 0 && hasConcept;
  let status: SplitStatus;
  let tone: SplitCheck['tone'] = 'muted';

  if (mode === 'pct') {
    const total = pctTotal(ids, pct);
    if (total !== 100) {
      valid = false;
      tone = 'warn';
      status = total < 100 ? { kind: 'pctMissing', value: 100 - total } : { kind: 'pctOver', value: total - 100 };
    } else {
      tone = 'ok';
      status = { kind: 'pctOk' };
    }
  } else if (mode === 'exact') {
    const total = ids.reduce((a, id) => a + (exact[id] ?? 0), 0);
    if (total !== amount) {
      valid = false;
      tone = 'warn';
      status = total < amount ? { kind: 'exactMissing', value: amount - total } : { kind: 'exactOver', value: total - amount };
    } else {
      tone = 'ok';
      status = { kind: 'exactOk' };
    }
  } else {
    status = { kind: 'each', value: ids.length ? Math.floor(amount / ids.length) : 0 };
  }

  if (!amount) {
    status = { kind: 'noAmount' };
    tone = 'muted';
  }
  if (!ids.length) {
    status = { kind: 'noPeople' };
    tone = 'warn';
  }
  if (amount && ids.length && !hasConcept && (mode === 'equal' || tone === 'ok')) {
    status = { kind: 'noConcept' };
    tone = 'muted';
  }
  return { valid, status, tone };
}
