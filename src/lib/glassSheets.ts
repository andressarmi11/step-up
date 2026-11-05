import { useEffect, useState } from 'react';
import { reducedTransparency } from './transparency';

/**
 * "Menús y hojas en cristal" (plan-asistente-y-glass 3b): the sheets that
 * rise from the bottom go Liquid Glass, with a Claridad control. Off by
 * default. Like the bar (navBar.ts) it's a property of this screen, kept in
 * localStorage and applied in main.tsx before the first paint, as
 * <html data-glass-sheets> plus --sheet-glass-bg (index.css does the rest).
 */
export interface GlassSheets {
  on: boolean;
  /** 0..100, 100 = the clearest. */
  clarity: number;
}

export const GLASS_SHEETS_DEFAULT: GlassSheets = { on: false, clarity: 50 };

const STORAGE_KEY = 'stepup.glassSheets';
const CHANGE_EVENT = 'stepup:glasssheets';

export function clampClarity(n: number): number {
  if (!Number.isFinite(n)) return GLASS_SHEETS_DEFAULT.clarity;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * How much of the surface the sheet keeps: 92 % at Claridad 0, 55 % at 100.
 * Never less than 55 %. Inside a glass sheet --text-faint becomes --text-muted
 * (index.css): at 55 % --text-faint alone gives ~4.2:1, muted keeps 4.5:1.
 */
export function sheetTint(clarity: number): number {
  return Math.round(92 - clampClarity(clarity) * 0.37);
}

export function readGlassSheets(): GlassSheets {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return GLASS_SHEETS_DEFAULT;
    const v = JSON.parse(raw) as Partial<GlassSheets>;
    return { on: v.on === true, clarity: clampClarity(Number(v.clarity)) };
  } catch {
    return GLASS_SHEETS_DEFAULT;
  }
}

export function saveGlassSheets(next: GlassSheets): void {
  const clean = { on: next.on, clarity: clampClarity(next.clarity) };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch { /* private mode: this session only */ }
  applyGlassSheets(clean);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: clean }));
}

/** The CSS for a setting: the tint, and whether glass applies at all. */
export function glassSheetsVars(s: GlassSheets, opts: { reducedTransparency?: boolean } = {}) {
  return {
    active: s.on && !opts.reducedTransparency,
    bg: `color-mix(in srgb, var(--surface) ${sheetTint(s.clarity)}%, transparent)`,
  };
}

export function applyGlassSheets(s: GlassSheets = readGlassSheets()): void {
  const root = document.documentElement;
  const v = glassSheetsVars(s, { reducedTransparency: reducedTransparency() });
  root.style.setProperty('--sheet-glass-bg', v.bg);
  if (v.active) root.setAttribute('data-glass-sheets', '');
  else root.removeAttribute('data-glass-sheets');
}

export function useGlassSheets(): [GlassSheets, (next: GlassSheets) => void] {
  const [value, setValue] = useState<GlassSheets>(readGlassSheets);
  useEffect(() => {
    const onChange = () => setValue(readGlassSheets());
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  return [value, saveGlassSheets];
}
