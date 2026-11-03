import { Link } from 'react-router-dom';
import { useT } from '@/i18n/language';
import { usePushNotifications } from './usePushNotifications';

/**
 * "Notificaciones apagadas · Activarlas": shown where a feature needs push
 * (Recordatorios, Atajos) while this device can't receive it. It points to
 * the one switch in Ajustes > Notificaciones instead of adding a second.
 */
export function NotificationsOffNotice({ off }: {
  /** Set by a feature that only needs local notices (budget alerts), not push. */
  off?: boolean;
} = {}) {
  const t = useT();
  const { state } = usePushNotifications();
  if (off === false || (off === undefined && state === 'granted')) return null;
  return (
    <Link
      to="/ajustes/notificaciones"
      style={{
        display: 'flex', alignItems: 'center', gap: 8, marginTop: 22, padding: '12px 14px',
        borderRadius: 'var(--radius-card)', background: 'var(--surface)', border: '1px solid var(--line)',
        color: 'var(--text)', textDecoration: 'none', fontSize: 'var(--text-base)',
      }}
    >
      <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--danger)', flex: 'none' }} />
      <span style={{ flex: 1 }}>{t('set.notifyOffNotice')}</span>
      <span style={{ color: 'var(--q10-text)', fontWeight: 600 }}>{t('set.notifyOffAction')}</span>
    </Link>
  );
}
