/**
 * Viajes (VIAJES.md): reached from Movimientos (and Inicio's card while one
 * is on). /viajes lists them; /viajes/:id is one trip: what it cost, where
 * the money came from, by category and its expenses.
 */
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { useTrips } from '@/data/local/trips';
import { formatMoney } from '@/domain/money/format';
import { categoryColor } from '@/domain/seed/categoryColor';
import { usePocketEntries } from '@/features/pockets/PocketsSheet';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { EMPTY } from '@/lib/empty';
import { todayISO } from '@/lib/todayISO';
import { AddEarlierSheet } from './AddEarlierSheet';
import { tripSummary } from './funding';
import { TripSheet } from './TripSheet';
import type { Trip } from './types';
import { card, mainButton, pill } from './ui';

export function TripsScreen() {
  const { id } = useParams();
  return id ? <TripDetail id={id} /> : <TripList />;
}

function TripList() {
  const t = useT();
  const navigate = useNavigate();
  const today = todayISO();
  const trips = useTrips();
  const rows = useLiveQuery(() => db.transactions.where('tripId').above('').toArray(), []) ?? EMPTY;
  const [creating, setCreating] = useState(false);
  const groups = [
    { key: 'current', label: t('trips.current'), items: trips.filter((x) => x.startDate <= today && today <= x.endDate) },
    { key: 'upcoming', label: t('trips.upcoming'), items: trips.filter((x) => x.startDate > today) },
    { key: 'past', label: t('trips.past'), items: trips.filter((x) => x.endDate < today) },
  ].filter((g) => g.items.length > 0);

  return (
    <Screen title={t('trips.title')} subtitle={t('trips.subtitle')} back={{ label: t('transactions.title'), to: '/movimientos' }}>
      {trips.length === 0 && <EmptyState title={t('trips.emptyTitle')} body={t('trips.emptyBody')} />}
      {groups.map((g) => (
        <section key={g.key} style={{ marginTop: 16 }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}>{g.label}</h2>
          <div style={{ display: 'grid', gap: 10 }}>
            {g.items.map((trip) => <TripCard key={trip.id} trip={trip} rows={rows} onOpen={() => navigate(`/viajes/${trip.id}`)} />)}
          </div>
        </section>
      ))}
      <button type="button" onClick={() => setCreating(true)} style={{ ...mainButton, marginTop: 20 }}>{t('trips.new')}</button>
      {creating && <TripSheet trip={null} onClose={() => setCreating(false)} />}
    </Screen>
  );
}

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
        <span style={{ flex: '1 1 140px', minWidth: 0, fontSize: 16, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{fill(t('trips.dates'), { from: dateLabel(trip.startDate, t), to: dateLabel(trip.endDate, t) })}</span>
      </span>
      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        {status}{pocket ? ` · ${fill(t('trips.paysPocket'), { pocket: pocket.name })}` : ''}
      </span>
      <span className="figures" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 8, fontSize: 13 }}>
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

function TripDetail({ id }: { id: string }) {
  const t = useT();
  const navigate = useNavigate();
  // undefined while it loads, null when there's no such trip (audit C-11).
  const trip = useLiveQuery(async () => {
    const found = id ? await db.trips.get(id) : undefined;
    return found && !found.deletedAt ? found : null;
  }, [id]);
  const rows = useLiveQuery(() => db.transactions.where('tripId').equals(id).toArray(), [id]) ?? EMPTY;
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const { entries } = usePocketEntries();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const s = useMemo(() => (trip ? tripSummary(trip, rows) : null), [trip, rows]);
  const list = useMemo(() => rows.filter((r) => r.type === 'expense' && r.status !== 'cancelled').sort((a, b) => b.date.localeCompare(a.date)), [rows]);

  if (trip === undefined) return <Screen title={t('trips.title')} back={{ label: t('trips.title'), to: '/viajes' }}>{null}</Screen>;
  if (!trip || !s) {
    return <Screen title={t('trips.title')} back={{ label: t('trips.title'), to: '/viajes' }}><EmptyState title={t('trips.gone')} body="" /></Screen>;
  }
  const pocket = trip.fund ? entries.find((e) => e.id === trip.fund!.pocketId) : undefined;
  const byId = new Map(categories.map((c) => [c.id, c]));
  const sub = fill(t('trips.dates'), { from: dateLabel(trip.startDate, t), to: dateLabel(trip.endDate, t) })
    + ' · ' + fill(t(s.count === 1 ? 'trips.countOne' : 'trips.countMany'), { n: s.count });

  return (
    <Screen
      title={trip.name}
      subtitle={sub}
      back={{ label: t('trips.title'), to: '/viajes' }}
      backAction={(
        // A 44 px button around the 34 px pill (audit C-7).
        <button type="button" onClick={() => setEditing(true)} style={{ border: 'none', background: 'none', padding: '5px 0', cursor: 'pointer', color: 'inherit' }}>
          <span style={{ ...pill, height: 34, padding: '0 12px', fontSize: 13, display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box' }}>{t('trips.editTitle')}</span>
        </button>
      )}
    >
      <section style={{ ...card, display: 'grid', gap: 10 }} data-testid="trip-summary">
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('trips.spentOnTrip')}</span>
        <span className="figures" style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' }}>{formatMoney(s.total)}</span>
        {trip.budget ? (
          <span className="figures" style={{ fontSize: 13, color: s.total > trip.budget ? 'var(--danger-text)' : 'var(--text-muted)' }}>
            {fill(t(s.total > trip.budget ? 'trips.overBudget' : 'trips.leftOver'), { amount: formatMoney(Math.abs(trip.budget - s.total)) })}
          </span>
        ) : null}
        {s.total > 0 && (
          <span aria-hidden style={{ display: 'flex', gap: 3, height: 10 }}>
            {s.fromSavings > 0 && <span style={{ flex: `${s.fromSavings} 1 0`, borderRadius: 5, background: 'var(--q10)' }} />}
            {s.fromBalance > 0 && <span style={{ flex: `${s.fromBalance} 1 0`, borderRadius: 5, background: 'var(--q25)' }} />}
          </span>
        )}
        <Line color="var(--q10)" label={fill(t('trips.fromSavings'), { pocket: pocket?.name ?? t('pk.unassigned') })} amount={s.fromSavings} hidden={!trip.fund && s.fromSavings === 0} />
        <Line color="var(--q25)" label={t('trips.fromBalance')} amount={s.fromBalance} />
      </section>

      {s.byCategory.length > 0 && (
        <section style={{ ...card, marginTop: 12, display: 'grid', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{t('trips.byCategory')}</h2>
          {s.byCategory.map((c) => {
            const cat = c.categoryId ? byId.get(c.categoryId) : undefined;
            return (
              <span key={c.categoryId ?? 'none'} style={{ display: 'grid', gap: 4 }}>
                <span className="figures" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat?.name ?? t('analytics.noCategory')}</span><b style={{ flex: 'none' }}>{formatMoney(c.amount)}</b>
                </span>
                <span aria-hidden style={{ height: 6, borderRadius: 3, background: 'var(--surface-sunken)', overflow: 'hidden' }}>
                  <span style={{ display: 'block', height: '100%', width: `${Math.round((c.amount / s.byCategory[0]!.amount) * 100)}%`, background: cat ? categoryColor(cat) : 'var(--text-faint)' }} />
                </span>
              </span>
            );
          })}
        </section>
      )}

      <h2 style={{ margin: '18px 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}>{t('trips.movements')}</h2>
      {list.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>{t('trips.noMovements')}</p>
      ) : (
        <div className="divided" style={{ ...card, padding: 0, overflow: 'hidden' }}>
          {list.map((r) => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px' }}>
              <span style={{ flex: 1, minWidth: 0, display: 'grid', gap: 1 }}>
                <span style={{ fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.concept}</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {dateLabel(r.date, t)}{r.categoryId && byId.get(r.categoryId) ? ` · ${byId.get(r.categoryId)!.name}` : ''}
                  {r.fundedAmount ? ` · ${fill(t('trips.fromSavings'), { pocket: pocket?.name ?? t('pk.unassigned') })}` : ''}
                </span>
              </span>
              <b className="figures" style={{ fontSize: 14, flex: 'none' }}>{formatMoney(r.amount)}</b>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={() => setAdding(true)} style={{ ...pill, width: '100%', marginTop: 14, color: 'var(--q10-text)' }}>{t('trips.addEarlier')}</button>

      {editing && <TripSheet trip={trip} onClose={() => setEditing(false)} onDeleted={() => navigate('/viajes')} />}
      {adding && <AddEarlierSheet trip={trip} onClose={() => setAdding(false)} />}
    </Screen>
  );
}

function Line({ color, label, amount, hidden }: { color: string; label: string; amount: number; hidden?: boolean }) {
  if (hidden) return null;
  return (
    <span className="figures" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
      <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: color, flex: 'none' }} />
      <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
      <b style={{ flex: 'none' }}>{formatMoney(amount)}</b>
    </span>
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
  return (
    <div style={{ marginBottom: 12 }}>
      <TripCard trip={trip} rows={rows} highlight onOpen={() => navigate(`/viajes/${trip.id}`)} />
    </div>
  );
}
