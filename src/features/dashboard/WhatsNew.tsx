import { useState } from 'react';
import { IconSparkles, IconX } from '@tabler/icons-react';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';

/**
 * "Qué cambió" (audit 2026-12-05, PRD-2; Root asked for it): once, at the top
 * of Inicio, after the app moves to a new MINOR that has notes here. Someone
 * opening the app for the first time sees nothing: there is nothing "new" for
 * them. A PATCH never shows it. Kept on this device.
 */
const KEY = 'stepup.seenVersion';
const NOTES: Record<string, TextKey[]> = {
  '1.38': ['whatsNew.v138a', 'whatsNew.v138b', 'whatsNew.v138c'],
  '1.39': ['whatsNew.v139a', 'whatsNew.v139b'],
  '1.40': ['whatsNew.v140a', 'whatsNew.v140b'],
  '1.41': ['whatsNew.v141a', 'whatsNew.v141b', 'whatsNew.v141c', 'whatsNew.v141d'],
};

const minorOf = (v: string) => v.split('.').slice(0, 2).join('.');

const rank = (minor: string) => { const [a = 0, b = 0] = minor.split('.').map(Number); return a * 1000 + b; };

/**
 * The notes to show for `current`, given the version seen last (and remembers
 * `current` when there are none). Someone who skipped a MINOR also gets its
 * notes (audit 2026-12-09, FE-8/PRD-1): newest first, at most 4 lines.
 */
export function notesFor(current: string, seen: string | null): TextKey[] | null {
  if (!seen || minorOf(seen) === minorOf(current)) return null;
  const from = rank(minorOf(seen));
  const to = rank(minorOf(current));
  const notes = Object.keys(NOTES)
    .filter((m) => rank(m) > from && rank(m) <= to)
    .sort((a, b) => rank(b) - rank(a))
    .flatMap((m) => NOTES[m]!);
  return notes.length ? notes.slice(0, 4) : null;
}

function readSeen(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
function writeSeen(v: string) {
  try { localStorage.setItem(KEY, v); } catch { /* shows again next time */ }
}

export function WhatsNew() {
  const t = useT();
  const current = import.meta.env.VITE_APP_VERSION as string;
  const [notes, setNotes] = useState(() => {
    const found = notesFor(current, readSeen());
    if (!found) writeSeen(current);
    return found;
  });
  if (!notes) return null;
  const close = () => { writeSeen(current); setNotes(null); };
  return (
    <section
      data-testid="whats-new"
      aria-labelledby="whats-new-title"
      style={{ position: 'relative', background: 'var(--surface)', borderRadius: 'var(--radius-card)', padding: '14px 48px 14px 16px', marginBottom: 8 }}
    >
      <h2 id="whats-new-title" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0, fontSize: 'var(--fs-15)', fontWeight: 700 }}>
        <IconSparkles size={17} stroke={2} aria-hidden style={{ color: 'var(--q10-text)' }} />
        {fill(t('whatsNew.title'), { version: minorOf(current) })}
      </h2>
      <ul style={{ listStyle: 'disc', margin: '8px 0 0', paddingLeft: 18, fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
        {notes.map((k) => <li key={k}>{t(k)}</li>)}
      </ul>
      <button
        type="button"
        onClick={close}
        aria-label={t('whatsNew.close')}
        className="hit"
        style={{
          position: 'absolute', top: 10, right: 10, width: 32, height: 32, borderRadius: 999, border: 'none', padding: 0,
          display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)', color: 'var(--text-muted)', cursor: 'pointer',
        }}
      >
        <IconX size={16} stroke={2} aria-hidden />
      </button>
    </section>
  );
}
