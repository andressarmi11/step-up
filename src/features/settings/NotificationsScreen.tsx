import { Link } from 'react-router-dom';
import { Screen } from '@/components/ui/Screen';
import { NotificationsSection } from '@/features/notifications/NotificationsSection';
import { usePushNotifications } from '@/features/notifications/usePushNotifications';
import { showToast } from '@/components/ui/Toast';
import { runSafe } from '@/lib/runSafe';
import { useT } from '@/i18n/language';
import { IS_NATIVE } from '@/lib/native';
import type { TextKey } from '@/i18n/texts';
import { useState } from 'react';
import { closingNoticeOn, setClosingNotice } from '@/features/dashboard/PeriodClosing';
import { useLiveQuery } from 'dexie-react-hooks';
import { localRepository } from '@/data/local/localRepository';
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
            color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer', fontFamily: 'inherit',
          }}
        >
          {t('set.notifyTest')}
        </button>
      )}

      <ClosingGroup />
      <DailyGroup reachesHere={push.state === 'granted'} />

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

/**
 * The notices the server sends, on by default: the Buzón summary at 10 a. m.
 * and "¿Anotaste lo de hoy?" at 8 p. m. (migration 0063, Root 2026-11-24),
 * and the Monday summary at 8 a. m. (migration 0072, Root 2026-12-14). Saved in the account, so every device follows one switch.
 * Without push on this device they still show (the other phone may get
 * them), with a note that this one won't (audit 2026-12-05, FE-2).
 */
function DailyGroup({ reachesHere }: { reachesHere: boolean }) {
  const t = useT();
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  if (!settings) return null;
  const rows = [
    { key: 'inboxDigest', id: 'inbox-digest', title: 'inbox.digestSetTitle', label: 'inbox.digestSetLabel', note: 'inbox.digestSetNote' },
    { key: 'dailyNudge', id: 'daily-nudge', title: 'nudge.setTitle', label: 'nudge.setLabel', note: 'nudge.setNote' },
    { key: 'weeklySummary', id: 'weekly-summary', title: 'weekly.setTitle', label: 'weekly.setLabel', note: 'weekly.setNote' },
  ] as const;
  return (<>
    {rows.map((r) => (
      <SettingsGroup key={r.id} title={t(r.title)} note={reachesHere ? t(r.note) : `${t(r.note)} ${t('set.notifyNeedsDevice')}`}>
        <div data-testid={r.id}>
          <ControlRow label={t(r.label)}>
            <Switch
              on={settings[r.key] !== false}
              onChange={(on) => void runSafe(() => localRepository.saveSettings({ ...settings, [r.key]: on }))}
              label={t(r.label)}
            />
          </ControlRow>
        </div>
      </SettingsGroup>
    ))}
  </>);
}
