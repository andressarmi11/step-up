import type { ReactNode } from 'react';

/**
 * One line of notice (design review 2026-11-10): plain text in the tone's
 * colour, no coloured box. Grey says, amber is the quincena's, red warns.
 */
export function Notice({ tone = 'muted', children, testId }: { tone?: 'muted' | 'amber' | 'red'; children: ReactNode; testId?: string }) {
  const color = tone === 'red' ? 'var(--danger-text)' : tone === 'amber' ? 'var(--q25-text)' : 'var(--text-muted)';
  return <p data-testid={testId} role={tone === 'red' ? 'alert' : undefined} style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.4, color }}>{children}</p>;
}
