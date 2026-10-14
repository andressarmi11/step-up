/**
 * Shared-account amounts are integers in the currency's smallest unit
 * (since 1.28.0): cents for dollars, euros and the like, so 20 USD in three
 * is 6,67 / 6,67 / 6,66; whole pesos for COP, CLP and ARS, as everywhere
 * else in the app. The server only adds them up, so it never needs to know.
 */
import { formatMoneyCents } from '../money/format';

const WHOLE = new Set(['COP', 'CLP', 'ARS']);

/** How many smallest units make one: 100 with cents, 1 without. */
export function scaleOf(currency: string): number {
  return WHOLE.has(currency) ? 1 : 100;
}

export function toUnits(minor: number, currency: string): number {
  return minor / scaleOf(currency);
}

export function toMinor(units: number, currency: string): number {
  return Math.round(units * scaleOf(currency));
}

/** A shared amount (smallest units) written in its currency: "$6.67", "$80.000". */
export function sharedMoney(minor: number, currency: string): string {
  return formatMoneyCents(toUnits(minor, currency), currency);
}

/**
 * Keeps what a shared amount field accepts: digits, and for currencies with
 * cents one decimal mark (',' or '.') with up to two decimals ("20,5").
 */
export function cleanTyped(raw: string, currency: string): string {
  if (scaleOf(currency) === 1) return raw.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12);
  const s = raw.replace(/[^\d.,]/g, '');
  const i = s.search(/[.,]/);
  const whole = (i < 0 ? s : s.slice(0, i)).replace(/^0+(?=\d)/, '').slice(0, 10);
  return i < 0 ? whole : `${whole || '0'}${s[i]}${s.slice(i + 1).replace(/\D/g, '').slice(0, 2)}`;
}

/** What was typed (cleanTyped), in smallest units: "20,5" USD → 2050; "80000" COP → 80000. */
export function parseTyped(text: string, currency: string): number {
  const [whole = '', dec = ''] = text.split(/[.,]/);
  const n = parseInt(whole || '0', 10) || 0;
  return scaleOf(currency) === 1 ? n : n * 100 + (parseInt(dec.padEnd(2, '0').slice(0, 2), 10) || 0);
}
