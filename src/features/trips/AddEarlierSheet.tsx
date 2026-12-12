/**
 * "Añadir gastos de antes" (VIAJES.md, Root 2026-10-26): tickets, the hotel
 * paid weeks before. They're only tagged: they keep coming from wherever they
 * were paid, so no month's money changes.
 */
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { showToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { runSafe } from '@/lib/runSafe';
import { addDays, parseISO, toISO } from '@/domain/dates';
import { formatMoney } from '@/domain/money/format';
import { SAVINGS_CATEGORY_ID } from '@/domain/types';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { EMPTY } from '@/lib/empty';
import { haptic } from '@/lib/haptic';
import { nowISO } from '@/lib/todayISO';
import type { Trip } from './types';
import { TripSheetFrame, mainButton } from './ui';

export function AddEarlierSheet({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const t = useT();
  const since = toISO(addDays(parseISO(trip.startDate), -90));
  const rows = useLiveQuery(
    () => db.transactions.filter((x) => x.type === 'expense' && !x.tripId && !x.sharedKind && x.status !== 'cancelled'
      && x.categoryId !== SAVINGS_CATEGORY_ID && x.date >= since && x.date <= trip.endDate).toArray(),
    [since, trip.endDate],
  ) ?? EMPTY;
  const list = [...rows].sort((a, b) => b.date.localeCompare(a.date));
  const [picked, setPicked] = useState<Set<string>>(new Set());

  function toggle(id: string) {
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function add() {
    if (picked.size === 0) return;
    haptic('medium');
    const now = nowISO();
    // All or none, in one write: a failure halfway left part of them in (audit C-10).
    const moved = rows.filter((tx) => picked.has(tx.id)).map((tx) => ({ ...tx, tripId: trip.id, updatedAt: now }));
    if (!(await runSafe(() => db.transactions.bulkPut(moved).then(() => true)))) return;
    showToast(t('trips.added'));
    onClose();
  }

  return (
    <TripSheetFrame label={t('trips.addEarlierTitle')} onClose={onClose}>
      <p style={{ margin: '0 0 12px', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('trips.addEarlierHint')}</p>
      {list.length === 0 ? (
        <p style={{ margin: '0 0 14px', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('trips.nothingToAdd')}</p>
      ) : (
        <div className="divided" style={{ background: 'var(--paper)', borderRadius: 20, overflow: 'hidden', marginBottom: 14 }}>
          {list.map((r) => {
            const on = picked.has(r.id);
            return (
              <button
                key={r.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(r.id)}
                style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '11px 14px', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text)', textAlign: 'left' }}
              >
                <span aria-hidden style={{
                  width: 22, height: 22, borderRadius: 7, flex: 'none', display: 'grid', placeItems: 'center', fontSize: 'var(--fs-15)', fontWeight: 600,
                  border: `2px solid ${on ? 'var(--q10)' : 'var(--line-strong)'}`, background: on ? 'var(--q10)' : 'transparent', color: 'var(--on-accent)',
                }}>{on ? '✓' : ''}</span>
                <span style={{ flex: 1, minWidth: 0, display: 'grid', gap: 1 }}>
                  <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.concept}</span>
                  <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{dateLabel(r.date, t)}</span>
                </span>
                <b className="figures" style={{ fontSize: 'var(--fs-15)' }}>{formatMoney(r.amount)}</b>
              </button>
            );
          })}
        </div>
      )}
      <button type="button" disabled={picked.size === 0} onClick={() => void add()} style={{ ...mainButton, opacity: picked.size ? 1 : 0.4 }}>
        {fill(t('trips.addN'), { n: picked.size || '' }).trim()}
      </button>
    </TripSheetFrame>
  );
}
