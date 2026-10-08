/**
 * Inicio (phone and tablet): the door to Cuentas compartidas, with what you
 * owe and are owed across every account. Hidden without the cloud.
 */
import { useNavigate } from 'react-router-dom';
import { useT } from '@/i18n/language';
import { homeLine } from './SharedScreen';
import { SvgIcon, USERS_ICON } from './ui';
import { sharedEnabled, useSharedState, useSharedTotals } from './useShared';

export function SharedHomeCard() {
  const t = useT();
  const navigate = useNavigate();
  const { snapshot, available } = useSharedState();
  const { owed, owe } = useSharedTotals(snapshot.groups);
  if (!sharedEnabled() || !available) return null;
  return (
    <button
      type="button"
      data-testid="shared-home-card"
      onClick={() => navigate('/compartidas')}
      className="row-hover"
      style={{
        marginTop: 12, width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: 14, borderRadius: 20,
        border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', textAlign: 'left',
      }}
    >
      <span aria-hidden style={{ width: 42, height: 42, flex: 'none', borderRadius: 13, display: 'grid', placeItems: 'center', background: 'var(--q10-soft)', color: 'var(--q10-text)' }}>
        <SvgIcon d={USERS_ICON} size={21} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>{t('shared.title')}</span>
        <span className="figures" style={{ display: 'block', fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
          {homeLine(owed, owe, snapshot.groups.length > 0, t)}
        </span>
      </span>
      <span aria-hidden style={{ fontSize: 22, color: 'var(--text-faint)' }}>›</span>
    </button>
  );
}
