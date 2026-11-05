/**
 * The bridge between what the parser understands ("con la tarjeta") and
 * what the user actually has set up.
 *
 * It lives apart from the parser because the parser is pure and knows
 * nothing about the database: it returns a method TYPE, and here we look up
 * which of the user's real methods that corresponds to.
 */
import type { Id, PaymentMethod, PaymentMethodType } from '../types';

/** The user's first method of that type, or null if they have none. */
export function methodByType(
  methodRows: PaymentMethod[],
  type: PaymentMethodType | null,
): Id | null {
  if (!type) return null;
  const exact = methodRows.find((m) => m.type === type);
  return exact?.id ?? null;
}

/**
 * The category to propose, giving priority to what's been learned.
 *
 * The keyword table is the floor: if the user has saved that concept under
 * another category before, that one wins. It's what makes the app get
 * better with use instead of being stuck with what someone guessed once.
 */
export function finalCategory(
  learned: Id | null,
  sugerida: Id | null,
  categoriasExistentes: Id[],
): Id | null {
  const exists = (id: Id | null) => id !== null && categoriasExistentes.includes(id);
  if (exists(learned)) return learned;
  if (exists(sugerida)) return sugerida;
  return null;
}

/** Longest first: "Banco de Bogotá" before "Bogotá", "Nu" only as a whole word. */
const BANKS: Array<[RegExp, string]> = [
  [/bancolombia/i, 'Bancolombia'],
  [/nequi/i, 'Nequi'],
  [/daviplata/i, 'Daviplata'],
  [/davivienda/i, 'Davivienda'],
  [/banco de bogot[aá]/i, 'Banco de Bogotá'],
  [/bbva/i, 'BBVA'],
  [/scotiabank|colpatria/i, 'Scotiabank Colpatria'],
  [/banco de occidente/i, 'Banco de Occidente'],
  [/banco popular/i, 'Banco Popular'],
  [/av ?villas/i, 'AV Villas'],
  [/ita[uú]/i, 'Itaú'],
  [/falabella/i, 'Falabella'],
  [/rappipay|rappicard/i, 'RappiPay'],
  [/lulo/i, 'Lulo Bank'],
  [/\bnu\b|nubank/i, 'Nu'],
];

/** The sender named in the message, if it names one. */
export function bankFromText(text: string): string | null {
  for (const [re, name] of BANKS) if (re.test(text)) return name;
  return null;
}

/**
 * Which of several methods of that type the text means (A-5): with a Visa
 * Bancolombia and a Nu, "tarjeta Nu *9876" is the Nu. First the last four
 * digits ("*9876") when a method's name has them, then the bank the text
 * names inside a method's name. null when nothing tells them apart, so the
 * caller keeps its usual choice.
 */
export function methodFromText(
  text: string,
  methodRows: PaymentMethod[],
  type: PaymentMethodType | null,
): Id | null {
  const pool = type ? methodRows.filter((m) => m.type === type) : methodRows;
  if (pool.length === 0) return null;
  for (const [, digits] of text.matchAll(/(?:\*|x{2,}|\bterminad[ao] en\s*|\bfinal\s*)(\d{4})\b/gi)) {
    const hit = pool.filter((m) => new RegExp(`(^|\\D)${digits}(\\D|$)`).test(m.name));
    if (hit.length === 1) return hit[0]!.id;
  }
  // The bank only picks among methods of a known type: "Bancolombia" names
  // both the debit and the Visa.
  const bank = type ? BANKS.find(([re]) => re.test(text)) : undefined;
  if (bank) {
    const hit = pool.filter((m) => bank[0].test(m.name));
    if (hit.length === 1) return hit[0]!.id;
  }
  return null;
}
