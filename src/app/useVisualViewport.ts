import { useEffect, useState } from 'react';

/** keyboard: the on-screen keyboard is (most likely) open. */
export interface ViewportBox { top: number; height: number; keyboard: boolean }

/** The visible box, given the visual viewport and the layout viewport height. */
export const boxFor = (top: number, height: number, layoutHeight: number): ViewportBox =>
  ({ top, height, keyboard: layoutHeight - height > 120 });

const boxOf = (v: VisualViewport) => boxFor(v.offsetTop, v.height, window.innerHeight);

/**
 * The part of the screen the user actually sees. On iOS the keyboard
 * shrinks and scrolls the visual viewport but not `position: fixed; inset: 0`,
 * so a full-screen overlay sized with this stays above the keyboard instead of
 * leaving the page behind it in view. While mounted it also stops the page
 * underneath from scrolling. Null where the browser lacks visualViewport.
 */
export function useVisualViewport(): ViewportBox | null {
  const read = (): ViewportBox | null => {
    const v = typeof window !== 'undefined' ? window.visualViewport : null;
    return v ? boxOf(v) : null;
  };
  const [box, setBox] = useState(read);
  useEffect(() => {
    const v = window.visualViewport;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    if (!v) return () => { root.style.overflow = prev; };
    // The tab bar hides while the keyboard is up: iOS shows what's under its accessory bar (index.css).
    const update = () => { const b = boxOf(v); setBox(b); root.toggleAttribute('data-keyboard', b.keyboard); };
    update();
    v.addEventListener('resize', update);
    v.addEventListener('scroll', update);
    return () => {
      v.removeEventListener('resize', update);
      v.removeEventListener('scroll', update);
      root.style.overflow = prev;
      root.removeAttribute('data-keyboard');
    };
  }, []);
  return box;
}
