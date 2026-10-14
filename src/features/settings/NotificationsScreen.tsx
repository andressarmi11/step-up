import { Link } from 'react-router-dom';
import { Screen } from '@/components/ui/Screen';
import { NotificationsSection } from '@/features/notifications/NotificationsSection';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { RowChevron, SettingsGroup, useSettingsBack } from './ui';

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
  return (
    <Screen title={t('notifications.title')} subtitle={t('set.notifyIntro')} back={back}>
      <SettingsGroup>
        <NotificationsSection />
      </SettingsGroup>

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
