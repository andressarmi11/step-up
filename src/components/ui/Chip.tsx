import type { ReactNode } from 'react';

/**
 * The app's chip (design review 2026-11-10, lot 7): always round, outlined,
 * the chosen one in the soft accent. New screens use this instead of a
 * style written by hand.
 */
export function Chip({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={label}
      style={{
        minHeight: 38, padding: '0 12px 0 6px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 7,
        border: `1px solid ${on ? 'var(--q10)' : 'var(--line-strong)'}`,
        background: on ? 'var(--q10-soft)' : 'var(--surface)',
        color: 'var(--text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}
