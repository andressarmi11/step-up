// What the app needs about the legal texts without the texts themselves
// (46 KB, both languages): they load with the Legal screens (audit F-8).
// UPDATED / CONSENT_VERSION: see documents.ts for when to bump them.

export const UPDATED = '2026-11-04';
/**
 * What an acceptance is recorded against. Usually UPDATED; it moves on its
 * own when a material change ships the same day as the last one, so everyone
 * accepts again (audit 2026-10-26 H-9).
 */
export const CONSENT_VERSION = '2026-11-04.2';

export type LegalSlug = 'aviso' | 'privacidad' | 'terminos' | 'cookies' | 'propiedad' | 'eliminar-cuenta';

export const SLUGS: LegalSlug[] = ['aviso', 'privacidad', 'terminos', 'cookies', 'propiedad', 'eliminar-cuenta'];
