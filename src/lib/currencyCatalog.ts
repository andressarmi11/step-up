/**
 * Countries and their currencies, for Ajustes → Moneda → "+ Agregar moneda"
 * (MONEDAS-Y-METODOS.md §1). The person types a country; the app supplies
 * the flag, symbol, name and rate, so nobody types a code or a rate.
 *
 * `rateToCOP` is only the fallback for when the rates service can't be
 * reached (fxRates.ts gives the real one): rough values, COP per 1 unit.
 */
export interface Country {
  es: string;
  en: string;
  code: string;
  flag: string;
  symbol: string;
  currencyName: string;
  rateToCOP: number;
}

const ROWS: Array<[string, string, string, string, string, string, number]> = [
  ['Colombia', 'Colombia', 'COP', '🇨🇴', '$', 'Peso colombiano', 1],
  ['Estados Unidos', 'United States', 'USD', '🇺🇸', 'US$', 'Dólar estadounidense', 4000],
  ['España', 'Spain', 'EUR', '🇪🇸', '€', 'Euro', 4400],
  ['Francia', 'France', 'EUR', '🇫🇷', '€', 'Euro', 4400],
  ['Alemania', 'Germany', 'EUR', '🇩🇪', '€', 'Euro', 4400],
  ['Italia', 'Italy', 'EUR', '🇮🇹', '€', 'Euro', 4400],
  ['México', 'Mexico', 'MXN', '🇲🇽', 'MX$', 'Peso mexicano', 220],
  ['Argentina', 'Argentina', 'ARS', '🇦🇷', 'AR$', 'Peso argentino', 4],
  ['Chile', 'Chile', 'CLP', '🇨🇱', 'CLP$', 'Peso chileno', 4],
  ['Perú', 'Peru', 'PEN', '🇵🇪', 'S/', 'Sol peruano', 1080],
  ['Brasil', 'Brazil', 'BRL', '🇧🇷', 'R$', 'Real brasileño', 800],
  ['Japón', 'Japan', 'JPY', '🇯🇵', '¥', 'Yen japonés', 27],
  ['Reino Unido', 'United Kingdom', 'GBP', '🇬🇧', '£', 'Libra esterlina', 5100],
  ['Canadá', 'Canada', 'CAD', '🇨🇦', 'CA$', 'Dólar canadiense', 2900],
  ['Australia', 'Australia', 'AUD', '🇦🇺', 'AU$', 'Dólar australiano', 2600],
  ['Nueva Zelanda', 'New Zealand', 'NZD', '🇳🇿', 'NZ$', 'Dólar neozelandés', 2400],
  ['Suiza', 'Switzerland', 'CHF', '🇨🇭', 'CHF', 'Franco suizo', 4500],
  ['China', 'China', 'CNY', '🇨🇳', 'CN¥', 'Yuan chino', 560],
  ['India', 'India', 'INR', '🇮🇳', '₹', 'Rupia india', 48],
  ['Corea del Sur', 'South Korea', 'KRW', '🇰🇷', '₩', 'Won surcoreano', 3],
  ['Uruguay', 'Uruguay', 'UYU', '🇺🇾', '$U', 'Peso uruguayo', 100],
  ['Bolivia', 'Bolivia', 'BOB', '🇧🇴', 'Bs', 'Boliviano', 580],
  ['Paraguay', 'Paraguay', 'PYG', '🇵🇾', '₲', 'Guaraní paraguayo', 0.5],
  ['Costa Rica', 'Costa Rica', 'CRC', '🇨🇷', '₡', 'Colón costarricense', 8],
  ['Panamá', 'Panama', 'PAB', '🇵🇦', 'B/.', 'Balboa panameño', 4000],
  ['República Dominicana', 'Dominican Republic', 'DOP', '🇩🇴', 'RD$', 'Peso dominicano', 66],
  ['Guatemala', 'Guatemala', 'GTQ', '🇬🇹', 'Q', 'Quetzal', 520],
  ['Suecia', 'Sweden', 'SEK', '🇸🇪', 'kr', 'Corona sueca', 380],
  ['Noruega', 'Norway', 'NOK', '🇳🇴', 'kr', 'Corona noruega', 370],
  ['Dinamarca', 'Denmark', 'DKK', '🇩🇰', 'kr', 'Corona danesa', 590],
  ['Polonia', 'Poland', 'PLN', '🇵🇱', 'zł', 'Esloti polaco', 1000],
  ['Turquía', 'Turkey', 'TRY', '🇹🇷', '₺', 'Lira turca', 100],
  ['Emiratos Árabes Unidos', 'United Arab Emirates', 'AED', '🇦🇪', 'AED', 'Dírham emiratí', 1090],
  ['Israel', 'Israel', 'ILS', '🇮🇱', '₪', 'Séquel israelí', 1100],
  ['Sudáfrica', 'South Africa', 'ZAR', '🇿🇦', 'R', 'Rand sudafricano', 220],
  ['Tailandia', 'Thailand', 'THB', '🇹🇭', '฿', 'Baht tailandés', 120],
  ['Singapur', 'Singapore', 'SGD', '🇸🇬', 'S$', 'Dólar singapurense', 3100],
  ['Hong Kong', 'Hong Kong', 'HKD', '🇭🇰', 'HK$', 'Dólar de Hong Kong', 515],
  ['Filipinas', 'Philippines', 'PHP', '🇵🇭', '₱', 'Peso filipino', 70],
  ['Egipto', 'Egypt', 'EGP', '🇪🇬', 'E£', 'Libra egipcia', 82],
  ['Marruecos', 'Morocco', 'MAD', '🇲🇦', 'MAD', 'Dírham marroquí', 430],
];

export const COUNTRIES: Country[] = ROWS.map(([es, en, code, flag, symbol, currencyName, rateToCOP]) => ({
  es, en, code, flag, symbol, currencyName, rateToCOP,
}));

/** Lower case, no accents: "Japón" and "japon" are the same search. */
export function normalizeSearch(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Up to 5 countries whose name (es/en), currency name or code contains `query` (2 letters minimum). */
export function searchCountries(query: string): Country[] {
  const q = normalizeSearch(query);
  if (q.length < 2) return [];
  return COUNTRIES.filter((c) => [c.es, c.en, c.currencyName, c.code].some((x) => normalizeSearch(x).includes(q))).slice(0, 5);
}

/** The first country using `code` (EUR → España). */
export function countryOf(code: string): Country | undefined {
  return COUNTRIES.find((c) => c.code === code);
}

/** Fallback "1 `code` = x `main`" from the rough table above; null when either is unknown. */
export function fallbackRate(code: string, main: string): number | null {
  const a = countryOf(code)?.rateToCOP;
  const b = countryOf(main)?.rateToCOP;
  return a && b ? a / b : null;
}
