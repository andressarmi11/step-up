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
