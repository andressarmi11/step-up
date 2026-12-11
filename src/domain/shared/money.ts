/**
 * Shared-account amounts are integers in the currency's smallest unit
 * (since 1.28.0): cents for dollars, euros and the like, so 20 USD in three
 * is 6,67 / 6,67 / 6,66; whole pesos for COP, CLP and ARS, as everywhere
 * else in the app. The server only adds them up, so it never needs to know.
 */
import { formatMoneyCents, groupTyped, parseMoney, shownTyped, unshownTyped } from '../money/format';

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

/**
 * A personal amount field, in whole units of its currency (audit 2026-11-15,
 * FIN-3): "12.99" USD → 12.99, "80000" COP → 80000; null when empty. Editing
 * a USD 12,99 purchase read "12.99" as 1299 when only digits were kept.
 */
export function parseTypedUnits(text: string, currency: string): number | null {
  return text.trim() ? toUnits(parseTyped(text, currency), currency) : null;
}

/** What a personal amount field shows for a saved amount in whole units: "12.99", "80000". */
export function unitsTyped(units: number, currency: string): string {
  const minor = toMinor(units, currency);
  const scale = scaleOf(currency);
  return minor % scale === 0 ? String(minor / scale) : (minor / scale).toFixed(2);
}

/**
 * A typed amount carried over to another currency (audit 2026-12-11, FIN-3):
 * to one without cents it's rounded the way the field shows it ("4.99" → "5"),
 * so what's seen is what's saved; to one with cents it's kept as typed.
 */
export function retyped(text: string, currency: string): string {
  if (!text || scaleOf(currency) > 1) return cleanTyped(text, currency);
  const n = Number(text.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? String(Math.round(n)).slice(0, 12) : cleanTyped(text, currency);
}

/**
 * "Valor de la cuota" is in the main currency (audit 2026-12-11, FIN-5): with
 * cents ("4,99" in MXN) it's typed, shown and read like the amount field, never 499.
 */
export function installmentTyped(raw: string, before: string, main: string): string {
  return scaleOf(main) > 1 ? cleanTyped(unshownTyped(raw, before, main), main) : groupTyped(raw, main);
}
export function installmentShown(text: string, main: string): string {
  return scaleOf(main) > 1 && text ? shownTyped(text, main) : text;
}
export function installmentValue(text: string, main: string): number | null {
  return scaleOf(main) > 1 ? parseTypedUnits(text, main) : parseMoney(text);
}
