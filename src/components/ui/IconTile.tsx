import type { ReactNode } from 'react';

/**
 * The app's one icon tile: a glyph in its colour on a soft sunken square
 * (the Ajustes look before 1.6.1, back by Root's request in 1.10.0). Every
 * row with an icon uses it, so the style stays the same across the app.
 */
export function IconTile({ tint, children, size = 30 }: { tint: string; children: ReactNode; size?: number }) {
  return (
    <span aria-hidden style={{
      width: size, height: size, borderRadius: Math.round(size * 0.3), flex: 'none', display: 'grid', placeItems: 'center',
      background: 'var(--surface-sunken)', color: tint,
    }}>
      {children}
    </span>
  );
}
