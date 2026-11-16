import { useEffect, useState } from 'react';

/**
 * "Texto: Normal / Grande" (audit 2026-11-15 FE-4, Root's D5 = a). Pinch zoom
 * stays off (1.11.1), so this is the way to make the letters bigger: every
 * size in the app is in rem, and "Grande" lifts <html>'s font-size from 16
 * to 18 px (×1.125). Like the bar and the glass sheets it belongs to this
 * phone: localStorage, applied in main.tsx before the first paint.
 */
export type TextSize = 'normal' | 'large';

const STORAGE_KEY = 'stepup.textSize';
const CHANGE_EVENT = 'stepup:textsize';
/** <html>'s font-size for each choice. */
export const TEXT_SIZE_ROOT: Record<TextSize, string> = { normal: '', large: '112.5%' };

export function readTextSize(): TextSize {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'large' ? 'large' : 'normal';
  } catch {
    return 'normal';
  }
}

export function applyTextSize(size: TextSize = readTextSize()): void {
  const root = document.documentElement;
  root.style.fontSize = TEXT_SIZE_ROOT[size];
  if (size === 'large') root.setAttribute('data-text-size', 'large');
  else root.removeAttribute('data-text-size');
}

export function saveTextSize(size: TextSize): void {
  try { localStorage.setItem(STORAGE_KEY, size); } catch { /* private mode: this session only */ }
  applyTextSize(size);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function useTextSize(): [TextSize, (size: TextSize) => void] {
  const [value, setValue] = useState<TextSize>(readTextSize);
  useEffect(() => {
    const onChange = () => setValue(readTextSize());
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  return [value, saveTextSize];
}
