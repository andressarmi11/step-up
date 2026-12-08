import { useRef } from 'react';
import type React from 'react';

const LONG_PRESS = 500;

/**
 * A long press on a row (iOS lists): `onLong` runs after half a second
 * held still, and the click that ends it doesn't also open the row.
 */
export function useLongPress<T>(onLong: (item: T) => void, enabled = true) {
  const timer = useRef<number | null>(null);
  const pressed = useRef(false);
  const cancel = () => { if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; } };
  return (item: T) => ({
    onPointerDown: () => {
      if (!enabled) return;
      cancel();
      timer.current = window.setTimeout(() => { timer.current = null; pressed.current = true; onLong(item); }, LONG_PRESS);
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!pressed.current) return;
      pressed.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
    onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel, onPointerMove: (e: React.PointerEvent) => { if (Math.abs(e.movementY) > 4) cancel(); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
}
