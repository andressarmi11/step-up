import { useCallback, useEffect, useState } from 'react';
import { listReviewed, reopenEntry, type ReviewedEntry } from '@/data/supabase/inbox';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';
import { IconCheck } from '@tabler/icons-react';
import { MovementAvatar } from '@/components/ui/BrandIcon';
import { formatMoney, formatMoneyCents } from '@/domain/money/format';
import { parseUtterance, type Parsed } from '@/domain/nlp/parse';
import { UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import { todayISO } from '@/lib/todayISO';
import { arrivalDay, bankFromText, sourceOf } from './review';

/**
 * Buzón › Revisados (Esencial, lámina 9): what was recorded or discarded in
 * the last 15 days. Recorded ones are already in Movimientos, so they only
 * show; a discarded one can come back to Por revisar.
 */
export function InboxReviewed({ onRestored }: { onRestored: () => void }) {
  const t = useT();
  const [rows, setRows] = useState<ReviewedEntry[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'done' | 'discarded'>('all');
  const today = todayISO();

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
    return <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--fs-15)', padding: '28px 8px' }}>{t('inbox.reviewedEmpty')}</p>;
  }
  const shown = rows.filter((r) => filter === 'all' || (filter === 'done' ? r.status === 'done' : r.status === 'discarded'));
  // By the day it arrived, newest first (the query already sorts them).
  const days: Array<{ day: string; items: Array<ReviewedEntry & { read: Parsed }> }> = [];
  for (const r of shown) {
    const day = arrivalDay(r.createdAt, today);
    const read = parseUtterance(r.text, day);
    const last = days[days.length - 1];
    if (last && last.day === day) last.items.push({ ...r, read });
    else days.push({ day, items: [{ ...r, read }] });
  }
  return (
    <>
      <div role="group" style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        {(['all', 'done', 'discarded'] as const).map((f) => (
          <button
            key={f}
            type="button"
            className="hit"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            style={{
              height: 30, padding: '0 12px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 'var(--fs-13)', fontWeight: 500,
              background: filter === f ? 'var(--text)' : 'var(--surface-sunken)', color: filter === f ? 'var(--paper)' : 'var(--text)',
            }}
          >
            {t(f === 'all' ? 'inbox.filterAll' : f === 'done' ? 'inbox.filterDone' : 'inbox.filterDiscarded')}
          </button>
        ))}
      </div>
      <div data-testid="inbox-reviewed">
        {days.map(({ day, items }) => {
          const total = items.reduce((a, r) => a + (r.status === 'done' && r.read.amount ? r.read.amount : 0), 0);
          return (
            <section key={day}>
              <div style={{ display: 'flex', justifyContent: 'space-between', margin: '16px 4px 6px', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
                <span>{day === today ? t('today.todayShort') : shortDay(day)}</span>
                <span className="figures">{items.length}{total > 0 ? ` · ${formatMoney(total)}` : ''}</span>
              </div>
              <div style={{ background: 'var(--surface-sunken)', borderRadius: 14, overflow: 'hidden' }}>
                {items.map((r, i) => {
                  const discarded = r.status === 'discarded';
                  const name = r.read.concept || bankFromText(r.text) || r.text.slice(0, 30);
                  const isIncome = r.read.type === 'income';
                  const src = t(`inbox.src.${sourceOf(r.origen)}`);
                  return (
                    <div
                      key={r.id}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 14px', minHeight: 58, borderTop: i ? '0.5px solid var(--line)' : 'none' }}
                    >
                      <MovementAvatar concept={name} icon={isIncome ? 'salary' : 'other'} color={UNCATEGORIZED_COLOR} size={34} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 'var(--fs-15)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: discarded ? 'var(--text-muted)' : 'var(--text)' }}>
                          {name}
                        </span>
                        <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
                          {[t(isIncome ? 'inbox.kindIncome' : 'inbox.kindExpense'), src, r.status === 'done' && r.ruleId ? t('inboxRules.recordedAuto') : null].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {r.read.amount != null && (
                        <span
                          className="figures"
                          style={{
                            flex: 'none', fontSize: 'var(--fs-15)', fontWeight: 500,
                            color: discarded ? 'var(--text-faint)' : isIncome ? 'var(--positive-text)' : 'var(--text)',
                            textDecoration: discarded ? 'line-through' : 'none',
                          }}
                        >
                          {isIncome ? '+' : ''}{formatMoneyCents(r.read.amount, r.read.currency)}
                        </span>
                      )}
                      {discarded ? (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void restore(r.id)}
                          aria-label={`${t('inbox.restore')}: ${name}`}
                          style={{
                            flex: 'none', height: 28, padding: '0 10px', borderRadius: 14, border: 'none', cursor: 'pointer',
                            background: 'var(--surface)', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-12)',
                          }}
                        >
                          {t('inbox.restore')}
                        </button>
                      ) : (
                        <span aria-label={t('inbox.reviewedDone')} style={{ flex: 'none', width: 18, height: 18, borderRadius: 9, background: 'var(--positive)', color: 'var(--knob)', display: 'grid', placeItems: 'center' }}>
                          <IconCheck size={11} stroke={3} aria-hidden />
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <p style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)', margin: '8px 4px 0' }}>{t('inbox.reviewedNote')}</p>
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
          id={`inbox-tab-${i}`}
          aria-controls={`inbox-panel-${i}`}
          aria-selected={tab === i}
          tabIndex={tab === i ? 0 : -1}
          onClick={() => onTab(i as 0 | 1)}
          // Arrows move between the two tabs, as a tablist does (F-18).
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = (1 - i) as 0 | 1;
            onTab(next);
            document.getElementById(`inbox-tab-${next}`)?.focus();
          }}
          className="hit"
          style={{
            height: 36, borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 'var(--fs-13)', fontWeight: 600,
            background: tab === i ? 'var(--seg-on)' : 'transparent', color: 'var(--text)',
            boxShadow: tab === i ? 'var(--shadow-1)' : 'none',
          }}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
