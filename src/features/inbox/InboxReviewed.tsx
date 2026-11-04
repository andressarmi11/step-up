import { useCallback, useEffect, useState } from 'react';
import { listReviewed, reopenEntry, type ReviewedEntry } from '@/data/supabase/inbox';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';

/**
 * Buzón › Revisados (Esencial, lámina 9): what was recorded or discarded in
 * the last 15 days. Recorded ones are already in Movimientos, so they only
 * show; a discarded one can come back to Por revisar.
 */
export function InboxReviewed({ onRestored }: { onRestored: () => void }) {
  const t = useT();
  const [rows, setRows] = useState<ReviewedEntry[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await listReviewed());
    } catch {
      setRows([]);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function restore(id: string) {
    setBusy(id);
    try {
      await reopenEntry(id);
      await load();
      onRestored();
    } finally {
      setBusy(null);
    }
  }

  if (rows === null) return <div style={{ height: 120 }} />;
  if (rows.length === 0) {
    return <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 14, padding: '28px 8px' }}>{t('inbox.reviewedEmpty')}</p>;
  }
  return (
    <>
      <div data-testid="inbox-reviewed" style={{ background: 'var(--surface-sunken)', borderRadius: 14, overflow: 'hidden', marginTop: 12 }}>
        {rows.map((r, i) => {
          const discarded = r.status === 'discarded';
          const src = t(`inbox.src.${r.origen === 'dictado' ? 'dictation' : r.origen === 'sms' ? 'sms' : 'atajo'}`);
          return (
            <div
              key={r.id}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', minHeight: 58,
                borderTop: i ? '0.5px solid var(--line)' : 'none',
              }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{
                  display: 'block', fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  color: discarded ? 'var(--text-muted)' : 'var(--text)',
                }}
                >
                  {r.text}
                </span>
                <span style={{ display: 'block', fontSize: 12, color: discarded ? 'var(--text-faint)' : 'var(--positive-text)' }}>
                  {[t(discarded ? 'inbox.reviewedDiscarded' : 'inbox.reviewedDone'), src, shortDay(r.createdAt.slice(0, 10))].join(' · ')}
                </span>
              </span>
              {discarded && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void restore(r.id)}
                  aria-label={`${t('inbox.restore')}: ${r.text.slice(0, 40)}`}
                  style={{
                    flex: 'none', height: 32, padding: '0 12px', borderRadius: 16, border: 'none', cursor: 'pointer',
                    background: 'var(--surface)', color: 'var(--q10-text)', fontWeight: 600, fontSize: 13,
                  }}
                >
                  {t('inbox.restore')}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-faint)', margin: '8px 4px 0' }}>{t('inbox.reviewedNote')}</p>
    </>
  );
}

/** Por revisar · N | Revisados: the two tabs on top of the buzón. */
export function InboxTabs({ tab, pending, onTab }: { tab: 0 | 1; pending: number; onTab: (t: 0 | 1) => void }) {
  const t = useT();
  const labels = [fill(t('inbox.tabPending'), { n: pending }), t('inbox.tabReviewed')];
  return (
    <div role="tablist" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', padding: 2, borderRadius: 10, background: 'var(--surface-sunken)', margin: '12px 0 4px' }}>
      {labels.map((l, i) => (
        <button
          key={l}
          type="button"
          role="tab"
          aria-selected={tab === i}
          onClick={() => onTab(i as 0 | 1)}
          style={{
            height: 32, borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
            background: tab === i ? 'var(--surface)' : 'transparent', color: 'var(--text)',
            boxShadow: tab === i ? 'var(--shadow-1)' : 'none',
          }}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
