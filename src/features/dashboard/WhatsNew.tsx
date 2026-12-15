import { useState } from 'react';
import { IconNews, IconX } from '@tabler/icons-react';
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
  '1.42': ['whatsNew.v142a', 'whatsNew.v142b', 'whatsNew.v142c'],
  '1.43': ['whatsNew.v143a', 'whatsNew.v143b'],
  '1.44': ['whatsNew.v144a', 'whatsNew.v144b'],
  '1.45': ['whatsNew.v145a'],
  '1.46': ['whatsNew.v146a'],
  '1.47': ['whatsNew.v147a'],
  '1.48': ['whatsNew.v148a', 'whatsNew.v148b'],
  '1.49': ['whatsNew.v149a', 'whatsNew.v149b', 'whatsNew.v149c'],
  '1.50': ['whatsNew.weeklySummary'],
  '1.51': ['whatsNew.v151a'],
  '1.52': ['whatsNew.v152a'],
  '1.54': ['whatsNew.v154a'],
  '1.53': ['whatsNew.v153a', 'whatsNew.v153b', 'whatsNew.v153c'],
};

const minorOf = (v: string) => v.split('.').slice(0, 2).join('.');

const rank = (minor: string) => { const [a = 0, b = 0] = minor.split('.').map(Number); return a * 1000 + b; };

/**
 * The notes to show for `current`, given the version seen last (and remembers
 * `current` when there are none). Someone who skipped a MINOR also gets its
 * notes (audit 2026-12-09, FE-8/PRD-1): newest first, at most 4 lines, the
 * first line of each MINOR before the rest.
 */
export function notesFor(current: string, seen: string | null): TextKey[] | null {
  if (!seen || minorOf(seen) === minorOf(current)) return null;
  const from = rank(minorOf(seen));
  const to = rank(minorOf(current));
  const lists = Object.keys(NOTES)
    .filter((m) => rank(m) > from && rank(m) <= to)
    .sort((a, b) => rank(b) - rank(a))
    .map((m) => NOTES[m]!);
  // Several skipped: the first line of each before any second line, so the
  // older MINORs aren't cut out (1.40 → 1.44 shows 1.44, 1.43, 1.42 and 1.41;
  // audit 2026-12-11, PRD-1).
  const notes: TextKey[] = [];
  for (let i = 0; notes.length < 4 && lists.some((l) => l[i]); i++) {
    for (const l of lists) if (l[i] && notes.length < 4) notes.push(l[i]!);
  }
  return notes.length ? notes : null;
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
      style={{ position: 'relative', display: 'flex', gap: 12, background: 'var(--surface)', borderRadius: 'var(--radius-card)', padding: '12px 48px 12px 16px' }}
    >
      <span aria-hidden style={{ width: 40, height: 40, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)', color: 'var(--text-muted)' }}>
        <IconNews size={20} stroke={1.8} />
      </span>
      <div style={{ flex: 1, minWidth: 0, paddingTop: 2 }}>
        <h2 id="whats-new-title" style={{ margin: 0, fontSize: 'var(--fs-15)', fontWeight: 500 }}>
          {fill(t('whatsNew.title'), { version: minorOf(current) })}
        </h2>
        <ul style={{ listStyle: 'disc', margin: '4px 0 0', paddingLeft: 18, fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
          {notes.map((k) => <li key={k}>{t(k)}</li>)}
        </ul>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label={t('whatsNew.close')}
        className="hit"
        style={{
          position: 'absolute', top: 16, right: 12, width: 32, height: 32, borderRadius: 999, border: 'none', padding: 0,
          display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)', color: 'var(--text-muted)', cursor: 'pointer',
        }}
      >
        <IconX size={16} stroke={2} aria-hidden />
      </button>
    </section>
  );
}
