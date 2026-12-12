import { useSyncExternalStore } from 'react';

/**
 * How your avatar looks (Perfil, prototype 2026-12-10): your initials or a
 * symbol, on one of eight colours. Kept on this phone only (no photos, Root
 * 2026-12-10); the name it draws from is the synced one.
 */
// The first is Step up's indigo, never --action: Grafito turns --action black (Root, 2026-12-11).
export const AVATAR_COLORS = ['var(--period-10)', 'var(--cat-hogar)', 'var(--cat-alimentacion)', 'var(--cat-transporte)', 'var(--cat-viajes)', 'var(--cat-suscripciones)', 'var(--cat-educacion)', 'var(--cat-servicios)'] as const;
export const AVATAR_SYMBOLS = ['star', 'heart', 'leaf', 'bolt', 'moon', 'sun', 'music', 'coffee'] as const;
export type AvatarSymbol = typeof AVATAR_SYMBOLS[number];
export interface AvatarStyle { mode: 'initials' | 'symbol'; symbol: AvatarSymbol; color: number }

const KEY = 'stepup.avatar';
const EVENT = 'stepup:avatar';
const DEFAULT: AvatarStyle = { mode: 'initials', symbol: 'star', color: 0 };
let cache: { raw: string | null; value: AvatarStyle } | null = null;

export function readAvatarStyle(): AvatarStyle {
  const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
  if (cache && cache.raw === raw) return cache.value;
  let value = DEFAULT;
  try {
    const p = raw ? JSON.parse(raw) as Partial<AvatarStyle> : {};
    value = {
      mode: p.mode === 'symbol' ? 'symbol' : 'initials',
      symbol: AVATAR_SYMBOLS.includes(p.symbol as AvatarSymbol) ? p.symbol as AvatarSymbol : 'star',
      color: Number.isInteger(p.color) && p.color! >= 0 && p.color! < AVATAR_COLORS.length ? p.color! : 0,
    };
  } catch { /* a bad value falls back to the default */ }
  cache = { raw, value };
  return value;
}

export function saveAvatarStyle(next: AvatarStyle) {
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener('storage', cb); };
}

export function useAvatarStyle(): AvatarStyle {
  return useSyncExternalStore(subscribe, readAvatarStyle, () => DEFAULT);
}
