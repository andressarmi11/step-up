/**
 * Step up AI (AHORRO-AI.md): what a chat message asks for, read with rules
 * on the device. No model, no network: an amount ("3M", "500 mil",
 * "$2.000.000"), a term ("6 meses", "1 año", "para diciembre") and the
 * category it names, if any.
 */
import { findAmount, normalizeText } from '../../nlp/numbers';
import type { Category, ISODate } from '../../types';

/** Lowercase, no accents, single spaces, "¿?¡!" gone. */
export function normalizeMessage(text: string): string {
  return normalizeText(text).replace(/[¿?¡!]/g, ' ').replace(/\s+/g, ' ').trim();
}

const WORD_NUMBERS: Record<string, number> = {
  un: 1, una: 1, uno: 1, one: 1, a: 1, an: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5,
  seis: 6, six: 6, siete: 7, seven: 7, ocho: 8, eight: 8, nueve: 9, nine: 9, diez: 10, ten: 10, once: 11, eleven: 11,
  doce: 12, twelve: 12, dieciocho: 18, eighteen: 18, veinticuatro: 24,
};

const MONTHS: Record<string, number> = {
  enero: 1, january: 1, febrero: 2, february: 2, marzo: 3, march: 3, abril: 4, april: 4, mayo: 5, may: 5,
  junio: 6, june: 6, julio: 7, july: 7, agosto: 8, august: 8, septiembre: 9, setiembre: 9, september: 9,
  octubre: 10, october: 10, noviembre: 11, november: 11, diciembre: 12, december: 12,
};

export interface Term {
  months: number;
  /** The piece of text that said it, to keep it away from the amount. */
  text: string;
}

/** "6 meses", "1 año", "medio año", "18 months", "en 10 semanas", "para diciembre". */
export function parseTerm(text: string, today: ISODate): Term | null {
  const s = normalizeMessage(text);
  if (/\b(medio ano|half a year)\b/.test(s)) return { months: 6, text: RegExp.lastMatch };
  const n = '(\\d{1,3}|' + Object.keys(WORD_NUMBERS).join('|') + ')';
  const m = new RegExp(`\\b${n}\\s*(meses|mes|months|month|anos|ano|years|year|semanas|semana|weeks|week)\\b`).exec(s);
  if (m) {
    const value = /^\d/.test(m[1]!) ? Number(m[1]) : WORD_NUMBERS[m[1]!]!;
    const unit = m[2]!;
    const months = /^(ano|year)/.test(unit) ? value * 12 : /^(semana|week)/.test(unit) ? Math.ceil(value / 4.345) : value;
    if (months >= 1 && months <= 120) return { months, text: m[0] };
  }
  const by = new RegExp(`\\b(?:para|antes de|en|by|before|in|until|hasta)\\s+(${Object.keys(MONTHS).join('|')})\\b`).exec(s);
  if (by) {
    const target = MONTHS[by[1]!]!;
    const now = Number(today.slice(5, 7));
    const months = ((target - now + 12) % 12) || 12;
    return { months, text: by[0] };
  }
  return null;
}

/**
 * The amount the message talks about: "3M", "2,5M", "3 millones", "3 palos",
 * "500 mil", "500k", "$2.000.000", "3 million". Under 1.000 it isn't money
 * (a "2" of "2 noches"), so it's ignored.
 */
export function parseAmount(text: string, today: ISODate): number | null {
  let s = normalizeMessage(text);
  const term = parseTerm(text, today);
  if (term) s = s.replace(term.text, ' ');
  s = s
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:m|mm|millon|millones|million|millions)\b/g, '$1 millones')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:thousand|k)\b/g, '$1 mil');
  const found = findAmount(s);
  if (!found || found.value < 1000) return null;
  return found.value;
}

/**
 * Words people use for the seeded categories, ES and EN. The user's own
 * category names always count too (categoryIn).
 */
const CATEGORY_WORDS: Record<string, string[]> = {
  'cat-alimentacion': ['alimentacion', 'comida', 'mercado', 'domicilio', 'domicilios', 'rappi', 'restaurante', 'food', 'groceries', 'delivery', 'deliveries'],
  'cat-transporte': ['transporte', 'uber', 'taxi', 'didi', 'gasolina', 'transport', 'rides', 'ride'],
  'cat-suscripciones': ['suscripcion', 'suscripciones', 'netflix', 'spotify', 'subscription', 'subscriptions'],
  'cat-entretenimiento': ['entretenimiento', 'salidas', 'rumba', 'cine', 'entertainment', 'going out'],
  'cat-compras': ['compras', 'ropa', 'shopping', 'clothes'],
  'cat-salud': ['salud', 'droguería', 'drogueria', 'farmacia', 'medicamentos', 'health', 'pharmacy'],
  'cat-hogar': ['hogar', 'arriendo', 'renta', 'home', 'rent'],
  'cat-servicios': ['servicios', 'luz', 'agua', 'utilities'],
  'cat-viajes': ['viajes', 'viaje', 'viajo', 'viajar', 'travel', 'trips'],
  'cat-educacion': ['educacion', 'estudio', 'education'],
  'cat-deudas': ['deudas', 'deuda', 'prestamo', 'credito', 'debts', 'loan'],
};

/** The category the message names, by the user's own name or a common word for it. */
export function categoryIn(text: string, categories: readonly Pick<Category, 'id' | 'name' | 'isArchived'>[]): string | null {
  const s = ` ${normalizeMessage(text)} `;
  const live = categories.filter((c) => !c.isArchived);
  const named = live
    .map((c) => ({ id: c.id, name: normalizeMessage(c.name) }))
    .filter((c) => c.name.length >= 3)
    .sort((a, b) => b.name.length - a.name.length)
    .find((c) => s.includes(` ${c.name} `) || s.includes(` ${c.name}?`));
  if (named) return named.id;
  const ids = new Set(live.map((c) => c.id));
  for (const [id, words] of Object.entries(CATEGORY_WORDS)) {
    if (!ids.has(id)) continue;
    if (words.some((w) => s.includes(` ${normalizeMessage(w)} `))) return id;
  }
  return null;
}
