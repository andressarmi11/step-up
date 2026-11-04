import { Link } from 'react-router-dom';
import { Screen } from '@/components/ui/Screen';
import { NotificationsSection } from '@/features/notifications/NotificationsSection';
import { usePushNotifications } from '@/features/notifications/usePushNotifications';
import { showToast } from '@/components/ui/Toast';
import { useT } from '@/i18n/language';
import { IS_NATIVE } from '@/lib/native';
import type { TextKey } from '@/i18n/texts';
import { useState } from 'react';
import { closingNoticeOn, setClosingNotice } from '@/features/dashboard/PeriodClosing';
import { ControlRow, RowChevron, SettingsGroup, Switch, useSettingsBack } from './ui';

/** What reaches this device once push is on; reminders link to their rule. */
const WHAT: Array<{ title: TextKey; sub: TextKey; to?: string }> = [
  { title: 'set.notifyWhatReminders', sub: 'set.notifyWhatRemindersSub', to: '/ajustes/recordatorios' },
  { title: 'set.notifyWhatShortcuts', sub: 'set.notifyWhatShortcutsSub' },
  { title: 'set.notifyWhatSavings', sub: 'set.notifyWhatSavingsSub' },
];

/**
 * Notificaciones: the one switch that lets this device receive push. It
 * serves everything the app sends (reminders, iOS Shortcut confirmations,
 * the end of a savings plan); Recordatorios only says WHEN to remind.
 */
export function NotificationsScreen() {
  const t = useT();
  const back = useSettingsBack();
  const push = usePushNotifications();
  // Índigo §7: a local notification through the app's service worker, so
  // the person sees what one looks like on this device. Nothing is sent
  // to the server.
  const sendTest = async () => {
    try {
      if (IS_NATIVE) {
        await (await import('@/lib/nativeNotifications')).sendNativeTest();
        showToast(t('set.notifyTestSent'));
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(t('set.notifyTestTitle'), {
        body: t('set.notifyTestBody'), icon: `${import.meta.env.BASE_URL}icons/icon-192.png`, tag: `test-${Date.now()}`,
      });
      showToast(t('set.notifyTestSent'));
    } catch {
      showToast(t('set.notifyTestFailed'));
    }
  };
  return (
    <Screen title={t('notifications.title')} subtitle={t('set.notifyIntro')} back={back}>
      <SettingsGroup>
        <NotificationsSection />
      </SettingsGroup>
      {push.state === 'granted' && (
        <button
          type="button"
          onClick={() => void sendTest()}
          style={{
            width: '100%', height: 46, margin: '12px 0 0', borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none',
            color: 'var(--q10-text)', fontWeight: 600, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit',
          }}
        >
          {t('set.notifyTest')}
        </button>
      )}

      <ClosingGroup />

      <SettingsGroup title={t('set.notifyWhat')}>
        {WHAT.map(({ title, sub, to }) => {
          const body = (<>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 'var(--text-md)' }}>{t(title)}</span>
              <span style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{t(sub)}</span>
            </span>
            {to && <RowChevron />}
          </>);
          const style = { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', minHeight: 56, color: 'var(--text)', textDecoration: 'none' } as const;
          return to
            ? <Link key={title} to={to} style={style}>{body}</Link>
            : <div key={title} style={style}>{body}</div>;
        })}
      </SettingsGroup>
    </Screen>
  );
}

/** Cierre de quincena: its once-per-period notice (PeriodClosing.tsx). Kept on this device. */
function ClosingGroup() {
  const t = useT();
  const [on, setOn] = useState(closingNoticeOn);
  const change = (next: boolean) => {
    setOn(next);
    setClosingNotice(next);
    if (IS_NATIVE) void import('@/lib/nativeNotifications').then((n) => n.scheduleLocalReminders()).catch(() => {});
  };
  return (
    <SettingsGroup title={t('closing.setTitle')} note={t('closing.setNote')}>
      <div data-testid="closing-notice">
        <ControlRow label={t('closing.setLabel')}>
          <Switch on={on} onChange={change} label={t('closing.setLabel')} />
        </ControlRow>
      </div>
    </SettingsGroup>
  );
}
