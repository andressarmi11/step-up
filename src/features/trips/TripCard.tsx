// Trip cards that other screens show (Inicio, Movimientos). Their own file so
// importing them doesn't pull TripsScreen into the first chunk (audit F-8).
import { IconChevronRight, IconPlane } from '@tabler/icons-react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/data/db';
import { useTrips } from '@/data/local/trips';
import { formatMoney } from '@/domain/money/format';
import { usePocketEntries } from '@/features/pockets/PocketsSheet';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { EMPTY } from '@/lib/empty';
import { todayISO } from '@/lib/todayISO';
import { tripSummary } from './funding';
import type { Trip } from './types';
import { card } from './ui';

/** A trip as a card: name, dates, what it cost against its budget or its pocket. Also Inicio's. */
export function TripCard({ trip, rows, onOpen, highlight }: {
  trip: Trip; rows: readonly Parameters<typeof tripSummary>[1][number][]; onOpen: () => void; highlight?: boolean;
}) {
  const t = useT();
  const today = todayISO();
  const { entries } = usePocketEntries();
  const s = tripSummary(trip, rows);
  const pocket = trip.fund ? entries.find((e) => e.id === trip.fund!.pocketId) : undefined;
  const days = dayCount(trip.startDate, trip.endDate);
  const status = today < trip.startDate
    ? fill(t('trips.startsIn'), { date: dateLabel(trip.startDate, t) })
    : today > trip.endDate ? t('trips.ended') : fill(t('trips.dayOf'), { n: dayCount(trip.startDate, today), total: days });
  // The bar: the pocket's amount when it has one, else the budget.
  const cap = trip.fund?.amount ?? trip.budget ?? null;
  const shown = trip.fund?.amount ? s.fromSavings : s.total;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="trip-card"
      style={{
        ...card, display: 'grid', gap: 8, width: '100%', textAlign: 'left', cursor: 'pointer', color: 'var(--text)',
        border: highlight ? '2px solid var(--q10)' : card.border,
      }}
    >
      <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8, rowGap: 2 }}>
        <span style={{ flex: '1 1 140px', minWidth: 0, fontSize: 'var(--fs-17)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</span>
        <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{fill(t('trips.dates'), { from: dateLabel(trip.startDate, t), to: dateLabel(trip.endDate, t) })}</span>
      </span>
      <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
        {status}{pocket ? ` · ${fill(t('trips.paysPocket'), { pocket: pocket.name })}` : ''}
      </span>
      <span className="figures" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 8, fontSize: 'var(--fs-13)' }}>
        <b>{fill(t(trip.fund?.amount ? 'trips.used' : 'trips.spent'), { amount: formatMoney(shown) })}</b>
        {cap ? <span style={{ color: 'var(--text-muted)' }}>{fill(t('trips.ofBudget'), { amount: formatMoney(cap) })}</span> : null}
      </span>
      {cap ? (
        <span aria-hidden style={{ display: 'block', height: 8, borderRadius: 4, background: 'var(--surface-sunken)', overflow: 'hidden' }}>
          <span style={{ display: 'block', height: '100%', width: `${Math.min(100, Math.round((shown / cap) * 100))}%`, background: shown > cap ? 'var(--danger)' : 'var(--q10)' }} />
        </span>
      ) : null}
    </button>
  );
}

/** Days from `from` to `to`, both counted. */
function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Inicio's card while a trip is on (VIAJES.md): the newest one covering today. Nothing otherwise. */
export function CurrentTripCard() {
  const navigate = useNavigate();
  const today = todayISO();
  const trips = useTrips();
  const trip = trips.filter((x) => x.startDate <= today && today <= x.endDate).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const rows = useLiveQuery(() => (trip ? db.transactions.where('tripId').equals(trip.id).toArray() : []), [trip?.id]) ?? EMPTY;
  if (!trip) return null;
  return <TripRow trip={trip} rows={rows} onOpen={() => navigate(`/viajes/${trip.id}`)} />;
}

/** Inicio's row for the trip on now, as the prototype draws it: the plane, the day and what is left. */
function TripRow({ trip, rows, onOpen }: { trip: Trip; rows: readonly Parameters<typeof tripSummary>[1][number][]; onOpen: () => void }) {
  const t = useT();
  const today = todayISO();
  const s = tripSummary(trip, rows);
  const cap = trip.fund?.amount ?? trip.budget ?? null;
  const shown = trip.fund?.amount ? s.fromSavings : s.total;
  const day = fill(t('trips.dayOf'), { n: dayCount(trip.startDate, today), total: dayCount(trip.startDate, trip.endDate) });
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="trip-card"
      className="row-hover"
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 64, border: 'none',
        borderRadius: 'var(--radius-card)', background: 'var(--surface)', color: 'var(--text)', font: 'inherit', textAlign: 'left', cursor: 'pointer',
      }}
    >
      <span aria-hidden style={{ width: 40, height: 40, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--action)', color: 'var(--on-action)' }}>
        <IconPlane size={20} stroke={1.8} />
      </span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</span>
        <span className="figures" style={{ fontSize: 'var(--fs-13)', color: shown > (cap ?? Infinity) ? 'var(--danger-text)' : 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {day}{' · '}{cap ? fill(t('trips.leftOf'), { amount: formatMoney(cap - shown) }) : fill(t('trips.spent'), { amount: formatMoney(shown) })}
        </span>
      </span>
      <IconChevronRight size={16} stroke={2} aria-hidden style={{ flex: 'none', color: 'var(--text-muted)' }} />
    </button>
  );
}
