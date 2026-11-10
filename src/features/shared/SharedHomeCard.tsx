/**
 * Inicio's header (Índigo §2): the door to Cuentas compartidas, a 34 px
 * circle beside the month, with an amber dot while you owe something.
 * Hidden without the cloud. It replaces the card at the end of Inicio.
 */
import { useNavigate } from 'react-router-dom';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { formatMoney } from '@/domain/money/format';
import { SvgIcon, USERS_ICON } from './ui';
import { sharedEnabled, useSharedState, useSharedTotals } from './useShared';

export function SharedHeaderButton() {
  const t = useT();
  const navigate = useNavigate();
  const { snapshot, available } = useSharedState();
  const { owed, owe } = useSharedTotals(snapshot.groups);
  if (!sharedEnabled() || !available) return null;
  return (
    <button
      type="button"
      data-testid="shared-header-button"
      data-tour="compartidas"
      onClick={() => navigate('/compartidas')}
      aria-label={`${t('shared.title')}: ${homeLine(owed, owe, snapshot.groups.length > 0, t)}`}
      className="row-hover"
      style={{
        position: 'relative', flex: 'none', width: 34, height: 34, borderRadius: 999, padding: 0,
        border: 'none', background: 'var(--surface)', color: 'var(--text-muted)',
        display: 'grid', placeItems: 'center', cursor: 'pointer',
      }}
    >
      <SvgIcon d={USERS_ICON} size={17} />
      {owe > 0 && (
        <span
          aria-hidden
          data-testid="shared-dot"
          style={{ position: 'absolute', top: -2, right: -2, width: 10, height: 10, borderRadius: 5, background: 'var(--q25)', border: '2px solid var(--paper)' }}
        />
      )}
    </button>
  );
}

/** The line under the "Cuentas compartidas" card on Inicio. */
function homeLine(owed: number, owe: number, hasGroups: boolean, t: ReturnType<typeof useT>): string {
  if (!hasGroups) return t('shared.homeEmpty');
  return fill(t('shared.homeSub'), { owe: formatMoney(owe), owed: formatMoney(owed) });
}

