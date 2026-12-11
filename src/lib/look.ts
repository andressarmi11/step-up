import { useEffect, useState } from 'react';

/**
 * Apariencia (rediseño minimalista, 2026-12-10): three looks of the same app,
 * chosen in Ajustes → Tema y barra. Like the bar's transparency it's kept in
 * localStorage (a property of this screen, not of the account) and applied in
 * main.tsx before React paints.
 *
 *  a  Tarjeta   — the balance on an indigo card, the active tab filled in colour
 *  b  Al aire   — the big figure on the background, a quiet grey active tab
 *  c  Grafito   — the quincena as a strip of days, black as the action colour
 *
 * <html data-look> drives the CSS tokens (--action, --on-action) and the
 * screens read useLook() for what changes in layout.
 */
export type Look = 'a' | 'b' | 'c';
export const LOOKS: Look[] = ['a', 'b', 'c'];
export const LOOK_DEFAULT: Look = 'a';

const STORAGE_KEY = 'stepup.look';
const CHANGE_EVENT = 'stepup:look';

export function readLook(): Look {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'a' || v === 'b' || v === 'c' ? v : LOOK_DEFAULT;
  } catch {
    return LOOK_DEFAULT;
  }
}

export function applyLook(look: Look = readLook()): void {
  document.documentElement.setAttribute('data-look', look);
}

export function saveLook(look: Look): void {
  try { localStorage.setItem(STORAGE_KEY, look); } catch { /* private mode: this session only */ }
  applyLook(look);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: look }));
}

/** The look, live: Ajustes changes it and every screen follows. */
export function useLook(): [Look, (next: Look) => void] {
  const [value, setValue] = useState<Look>(readLook);
  useEffect(() => {
    const onChange = () => setValue(readLook());
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  return [value, saveLook];
}
