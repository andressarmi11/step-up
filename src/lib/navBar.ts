import { useEffect, useState } from 'react';
import { readLook, useLook, type Look } from './look';
import { reducedTransparency } from './transparency';

/**
 * How see-through the floating tab bar is (BARRA.md): Settings.navBar.
 *
 * Kept in localStorage, not in the synced Settings: like the language, it's
 * a property of this screen, not of the account. It's applied in main.tsx
 * before React paints, so the bar never flashes another style.
 *
 * Only the phone's tab bar (and the tablet rail's +) reads it; the desktop
 * sidebar doesn't.
 */
export interface NavBarSettings {
  /** 15..100. 100 = solid. */
  opacity: number;
  /** The + takes the bar's glass instead of solid --q10. */
  fabGlass: boolean;
}

/** Cristal iPhone by default (plan-asistente-y-glass 3a): light, clear glass, the + too. */
export const NAV_BAR_DEFAULT: NavBarSettings = { opacity: 50, fabGlass: true };
export const NAV_BAR_MIN = 15;

/** The three shortcuts: they set the opacity (and Glass/Solid the +). */
export const NAV_PRESETS = { solid: 100, translucent: 88, glass: 50 } as const;
export type NavPreset = keyof typeof NAV_PRESETS;

/** At or below this it's Cristal iPhone: short blur, high saturation, light edge, lens on the active tab. */
const GLASS_MAX = 55;

const STORAGE_KEY = 'stepup.navBar';
const CHANGE_EVENT = 'stepup:navbar';

export function clampOpacity(n: number): number {
  if (!Number.isFinite(n)) return NAV_BAR_DEFAULT.opacity;
  return Math.max(NAV_BAR_MIN, Math.min(100, Math.round(n)));
}

/** The shortcut an opacity corresponds to, or null for a slider value in between. */
export function presetOf(opacity: number): NavPreset | null {
  const hit = (Object.keys(NAV_PRESETS) as NavPreset[]).find((k) => NAV_PRESETS[k] === opacity);
  return hit ?? null;
}

/**
 * The style an opacity draws (what navBarVars does with it): Sólida at 100,
 * Cristal at or below GLASS_MAX, Translúcida in between. Every value is one.
 */
export function modeOf(opacity: number): NavPreset {
  const o = clampOpacity(opacity);
  return o >= 100 ? 'solid' : o <= GLASS_MAX ? 'glass' : 'translucent';
}

/**
 * The opacities the slider can reach inside each style (Root, 2026-12-11):
 * moving it tunes the chosen style and never jumps to another one.
 */
export const MODE_RANGE: Record<NavPreset, readonly [number, number]> = {
  solid: [100, 100], translucent: [GLASS_MAX + 1, 99], glass: [NAV_BAR_MIN, GLASS_MAX],
};

/** A slider value, kept inside the style it was moved in. */
export function opacityInMode(opacity: number, mode: NavPreset): number {
  const [lo, hi] = MODE_RANGE[mode];
  return Math.max(lo, Math.min(hi, clampOpacity(opacity)));
}

/** Choosing a shortcut: Glass turns the + glass too, Solid turns it off. */
export function applyPreset(current: NavBarSettings, preset: NavPreset): NavBarSettings {
  return {
    opacity: NAV_PRESETS[preset],
    fabGlass: preset === 'glass' ? true : preset === 'solid' ? false : current.fabGlass,
  };
}

export function readNavBar(): NavBarSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return NAV_BAR_DEFAULT;
    const v = JSON.parse(raw) as Partial<NavBarSettings>;
    return { opacity: clampOpacity(Number(v.opacity)), fabGlass: v.fabGlass === true };
  } catch {
    return NAV_BAR_DEFAULT;
  }
}

export function saveNavBar(next: NavBarSettings): void {
  const clean = { opacity: clampOpacity(next.opacity), fabGlass: next.fabGlass };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch { /* private mode: this session only */ }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: clean }));
}

/**
 * The CSS the bar and the + read (--nav-*, --fab-*). Pure: the colours are
 * tokens, so light and dark come from tokens.css, not from here.
 *
 *  100      solid surface, no backdrop-filter
 *  56–99    translucent: blur(20px) saturate(140%)
 *  ≤55      Cristal iPhone: a light gradient, blur(22px) saturate(190%) so
 *           what's behind reads as colour, white edge and top highlight,
 *           the active tab as a lighter lens with the accent ink
 *
 * `reducedTransparency` (prefers-reduced-transparency: reduce, or a phone
 * that can't afford the blur: lib/transparency.ts) forces 100.
 */
export function navBarVars(s: NavBarSettings, opts: { reducedTransparency?: boolean; look?: Look } = {}): Record<string, string> {
  const look = opts.look ?? 'b';
  const o = opts.reducedTransparency ? 100 : clampOpacity(s.opacity);
  const solid = o >= 100;
  const glass = o <= GLASS_MAX;
  const tint = (n: number) => `color-mix(in srgb, var(--surface) ${n}%, transparent)`;
  const bg = solid ? 'var(--surface)' : glass ? `linear-gradient(180deg, ${tint(o + 18)}, ${tint(o)})` : tint(o);
  const filter = solid ? 'none' : glass ? 'blur(22px) saturate(190%)' : 'blur(20px) saturate(140%)';
  const border = glass ? 'var(--nav-glass-border)' : 'var(--line-strong)';
  const shadow = glass
    ? 'inset 0 1px 1px var(--nav-glass-highlight), 0 12px 34px var(--nav-glass-drop)'
    : 'var(--shadow-3)';
  const fabGlass = s.fabGlass && !solid;
  // Grafito: a dark pill whatever the transparency, the active tab white.
  if (look === 'c') {
    const dark = (n: number) => `color-mix(in srgb, var(--nav-graphite) ${n}%, transparent)`;
    const gbg = solid ? 'var(--nav-graphite)' : dark(Math.max(o, 72));
    return {
      '--nav-bg': gbg, '--nav-filter': filter, '--nav-border': 'transparent', '--nav-shadow': 'var(--shadow-3)',
      '--nav-active': 'var(--nav-graphite-active)', '--nav-active-ink': 'var(--nav-graphite-active-ink)', '--nav-active-shadow': 'none',
      '--nav-ink': 'var(--nav-graphite-ink)',
      '--fab-bg': 'var(--action)', '--fab-color': 'var(--on-action)', '--fab-border': 'transparent',
      '--fab-shadow': 'var(--shadow-3)', '--fab-filter': 'none',
    };
  }
  // Tarjeta: the active tab filled with the action colour.
  const filled = look === 'a';
  return {
    '--nav-bg': bg,
    '--nav-filter': filter,
    '--nav-border': border,
    '--nav-shadow': shadow,
    '--nav-active': filled ? 'var(--action)' : solid ? 'var(--line-strong)' : glass ? 'var(--glass-lens)' : `color-mix(in srgb, var(--line-strong) ${Math.max(o, 60)}%, transparent)`,
    '--nav-active-ink': filled ? 'var(--on-action)' : glass ? 'var(--q10)' : 'var(--text)',
    '--nav-active-shadow': !filled && glass ? 'inset 0 1px 1px var(--nav-glass-highlight), 0 2px 8px rgba(0, 0, 0, .08)' : 'none',
    // Over whatever shows through, the idle tabs need more contrast than --text-faint.
    '--nav-ink': glass ? 'var(--text-2)' : 'var(--text-faint)',
    '--fab-bg': fabGlass ? bg : 'var(--action)',
    '--fab-color': fabGlass ? 'var(--q10)' : 'var(--on-action)',
    '--fab-border': fabGlass ? border : 'transparent',
    '--fab-shadow': fabGlass ? shadow : '0 10px 30px color-mix(in srgb, var(--q10) 35%, transparent)',
    '--fab-filter': fabGlass ? filter : 'none',
  };
}



/** Writes the variables on <html>. Called before the first paint and on every change. */
export function applyNavBar(s: NavBarSettings = readNavBar()): void {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(navBarVars(s, { reducedTransparency: reducedTransparency(), look: readLook() }))) {
    root.style.setProperty(k, v);
  }
}

/** The setting, live: the Ajustes screen changes it, the bar follows. */
export function useNavBar(): [NavBarSettings, (next: NavBarSettings) => void] {
  const [value, setValue] = useState<NavBarSettings>(readNavBar);
  useEffect(() => {
    const onChange = () => setValue(readNavBar());
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  return [value, saveNavBar];
}

/**
 * The variables for the current setting, applied to <html> and returned (the
 * settings preview draws them inline). Follows prefers-reduced-transparency
 * as it changes.
 */
export function useNavBarStyle(): Record<string, string> {
  const [settings] = useNavBar();
  const [look] = useLook();
  const [reduced, setReduced] = useState(reducedTransparency);
  useEffect(() => {
    let mq: MediaQueryList;
    try { mq = window.matchMedia('(prefers-reduced-transparency: reduce)'); } catch { return; }
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  const vars = navBarVars(settings, { reducedTransparency: reduced, look });
  useEffect(() => {
    const root = document.documentElement;
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    // Serialized so the effect runs when a value changes, not every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(vars)]);
  return vars;
}
