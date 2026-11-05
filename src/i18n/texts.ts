/**
 * Interface texts, in both languages.
 *
 * A plain object instead of an i18n library: the app has two languages and
 * doesn't need CLDR-rule pluralization, complex interpolation, or
 * per-locale lazy loading. A dependency here would be weight with no gain.
 *
 * Spanish is the reference: if a key is missing in English, it falls back to
 * it (see language.tsx). A loose Spanish word on screen is preferable to a
 * "missing.translation.key".
 *
 * What does NOT get translated, and why:
 *  - Dictation and the text interpreter (domain/nlp) understand Spanish:
 *    "gasté 45 mil en el almuerzo". Translating the interface doesn't make
 *    them bilingual, so the screen warns about it instead of lying.
 *  - Category names and card names are user data,
 *    not app data.
 *
 * Each language has its own file — texts.es.ts and texts.en.ts — so the app
 * ships only Spanish in its first chunk and fetches English when it's the
 * active language (audit F-8). New text goes in BOTH files. This module puts
 * them back together for whatever needs both at once: the push text bundled
 * for the ingest Edge Function, the landing and tests.
 */
import { ES } from './texts.es';
import { EN } from './texts.en';

export const TEXTS = { es: ES, en: EN } as const;

export type { TextKey } from './texts.es';
