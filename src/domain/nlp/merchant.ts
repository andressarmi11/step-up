/**
 * "Descartar siempre" remembers who a movement comes from: its concept,
 * normalized. Shared by the inbox (which discards the rest from that
 * merchant) and ingest (which then doesn't notify them).
 */
import { normalize } from '../inference/conceptInference';

export function merchantKey(concept: string): string {
  return normalize(concept);
}

/**
 * Names the SMS reader gives when the bank names nobody. Remembering one
 * would discard every transfer, withdrawal or QR payment from then on, in
 * silence (audit C3, 2026-10-26).
 */
const GENERIC = new Set(['transferencia', 'transferencia recibida', 'retiro', 'pago qr', 'consignacion', 'ingreso']);

export function canRemember(concept: string): boolean {
  const key = merchantKey(concept);
  return key !== '' && !GENERIC.has(key) && !key.startsWith('pago tarjeta');
}

/** What ruleFor needs of a rule of the Buzón (inbox_rules, migration 0074). */
export interface RuleKey {
  merchant: string;
}

/**
 * Reglas del Buzón: the rule for a concept, when its merchant starts with
 * the rule's word or has it from the start of a word ("rappi" matches
 * "rappi colombia" and "pago rappi", never "ara" in "parada"). The longest
 * word wins. Never for a generic name (Transferencia, Retiro, Pago QR):
 * canRemember. The same function runs in the app and in ingest.
 */
export function ruleFor<R extends RuleKey>(concept: string, rules: readonly R[]): R | null {
  if (!canRemember(concept)) return null;
  const key = ` ${ruleMerchant(concept)}`;
  let best: R | null = null;
  for (const r of rules) {
    if (r.merchant.length < 3 || !key.includes(` ${r.merchant}`)) continue;
    if (!best || r.merchant.length > best.merchant.length) best = r;
  }
  return best;
}

/** A merchant as rules read it: normalized, "RAPPI*COLOMBIA" as two words, at most 60 letters. */
export function ruleMerchant(concept: string): string {
  return merchantKey(concept.replace(/[*._/-]+/g, ' ')).slice(0, 60).trim();
}
