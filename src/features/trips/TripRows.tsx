/**
 * In the + (and the inbox) while a trip is on (VIAJES.md): "Viaje: Cartagena"
 * with a way out of it, and, when a pocket pays the trip, "Se paga con:
 * Bolsillo X | Mi disponible" with what's left.
 */
import { Segmented } from '@/components/ui/Segmented';
import { formatMoney } from '@/domain/money/format';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import type { PayWith } from './funding';
import type { Trip } from './types';

export function TripRows({ trip, on, onToggle, payWith, onPayWith, pocketName, left, amount }: {
  trip: Trip; on: boolean; onToggle: () => void; payWith: PayWith; onPayWith: (p: PayWith) => void;
  pocketName: string; left: number; amount: number;
}) {
  const t = useT();
  const pays = on && !!trip.fund && payWith === 'pocket';
  const line = !pays ? null
    : left <= 0 ? t('trips.emptyLine')
      : amount > left ? fill(t('trips.partLine'), { amount: formatMoney(left) })
        : fill(t('trips.leftLine'), { amount: formatMoney(left - amount) });
  return (
    <div data-testid="trip-rows" style={{ display: 'grid', gap: 8, padding: '10px 12px', borderRadius: 14, border: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('trips.trip')}</span>
        <button
          type="button"
          aria-pressed={on}
          onClick={onToggle}
          style={{
            minHeight: 32, padding: '0 12px', borderRadius: 999, cursor: 'pointer', fontSize: 'var(--fs-13)', fontWeight: 600,
            border: `1.5px solid ${on ? 'var(--q10)' : 'var(--line)'}`,
            background: on ? 'color-mix(in srgb, var(--q10) 14%, var(--surface))' : 'transparent',
            color: on ? 'var(--q10-text)' : 'var(--text-muted)',
          }}
        >
          {on ? `${trip.name} ✕` : t('trips.notInTrip')}
        </button>
      </div>
      {on && trip.fund && (
        <>
          <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('trips.payWith')}</span>
          <Segmented
            size="s"
            label={t('trips.payWith')}
            value={payWith}
            onChange={onPayWith}
            options={[
              { value: 'pocket', label: fill(t('trips.payPocket'), { pocket: pocketName }) },
              { value: 'balance', label: t('trips.sourceBalance') },
            ]}
          />
          {line && <span className="figures" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{line}</span>}
        </>
      )}
    </div>
  );
}
