/**
 * The colour a category is PAINTED with, which isn't the same as the one
 * that gets STORED.
 *
 * The database stores a portable hex, because that row travels to Postgres
 * and is also read by the native app, which doesn't understand CSS. But a
 * fixed hex doesn't adapt to dark mode: category colours need to gain
 * luminosity on a black background to keep their contrast.
 *
 * The way out: categories that ship by default are painted with their token
 * (`var(--cat-hogar)`), which already carries a light and a dark variant;
 * ones the user created or customized use the stored hex as-is. That way
 * the data stays portable and the screen stays readable.
 *
 * On top of that, each category has an intensity the user picks under its
 * colours (-2 … 2, 0 = as is): softer blends it into the card behind it,
 * stronger raises its chroma (more in dark mode, where the palette has room)
 * and, in light mode, darkens it a little for contrast (--cat-boost-l and
 * --cat-boost-c in tokens.css).
 */
import type { Category } from '../types';
import { DEFAULT_CATEGORIES } from './defaultCategories';

/** Ids of the seeded categories that have a token of their own. */
const WITH_TOKEN = new Set([
  'cat-hogar', 'cat-alimentacion', 'cat-transporte', 'cat-entretenimiento',
  'cat-viajes', 'cat-salud', 'cat-suscripciones', 'cat-compras',
  'cat-educacion', 'cat-servicios', 'cat-deudas', 'cat-ahorro',
]);

export const MIN_INTENSITY = -2;
export const MAX_INTENSITY = 2;

/** -2 … 2, whatever came from storage. */
export function clampIntensity(n: number | null | undefined): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
  return Math.max(MIN_INTENSITY, Math.min(MAX_INTENSITY, Math.round(n)));
}

/** How much of the colour is left when softened: -1 → 72%, -2 → 50%. */
const SOFT_PCT = { [-1]: 72, [-2]: 50 } as Record<number, number>;

/**
 * Stronger needs CSS relative colours (Chrome 119, Safari 18); a browser
 * without them would drop the whole declaration, so it paints as is.
 */
let relativeColors: boolean | null = null;
function supportsRelativeColors(): boolean {
  if (relativeColors === null) {
    relativeColors = typeof CSS === 'undefined' || typeof CSS.supports !== 'function'
      ? true
      : CSS.supports('color', 'oklch(from red calc(l - 0.1) calc(c * 1.2) h)');
  }
  return relativeColors;
}

/** A colour (hex or token) at an intensity. */
export function withIntensity(base: string, intensity: number | null | undefined): string {
  const k = clampIntensity(intensity);
  if (k < 0) return `color-mix(in oklab, ${base} ${SOFT_PCT[k]}%, var(--surface))`;
  if (k > 0 && supportsRelativeColors()) {
    return `oklch(from ${base} calc(l + var(--cat-boost-l, 0) * ${k}) calc(c * (1 + var(--cat-boost-c, 0.1) * ${k})) h)`;
  }
  return base;
}

/** A palette hex -> its token: '#C24976' -> 'var(--cat-hogar)'. */
const TOKEN_BY_HEX = new Map(
  DEFAULT_CATEGORIES.filter((c) => WITH_TOKEN.has(c.id)).map((c) => [c.color.toUpperCase(), `var(--${c.id})`]),
);

/**
 * 'cat-hogar' -> 'var(--cat-hogar)'. A palette colour is painted with its
 * token whichever category picked it (a seeded category moved to another
 * colour used to keep its own); a seeded one with an older, off-palette
 * hex keeps its token, and any other hex is painted as stored.
 */
export function categoryColor(category: Pick<Category, 'id' | 'color' | 'colorIntensity'> | null | undefined): string {
  if (!category) return 'var(--text-faint)';
  const base = TOKEN_BY_HEX.get(category.color.toUpperCase())
    ?? (WITH_TOKEN.has(category.id) ? `var(--${category.id})` : category.color);
  return withIntensity(base, category.colorIntensity);
}

/** For 'Others' and 'No category', which aren't a real category. */
export const UNCATEGORIZED_COLOR = 'var(--text-faint)';
