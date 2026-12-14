import { Screen } from '@/components/ui/Screen';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { NotificationsOffNotice } from '@/features/notifications/NotificationsOffNotice';
import { BANK_NOTICES_ON } from '@/lib/bankNotifications';
import { AutomationSection } from './AutomationSection';
import { BankNoticesSection } from './BankNoticesSection';
import { InstallShortcuts } from './InstallShortcuts';
import { ShortcutKeysSection } from './ShortcutKeysSection';
import { SettingsGroup, useSettingsBack } from './ui';

const STEPS: TextKey[] = ['set.shortcutStep1', 'set.shortcutStep2', 'set.shortcutStep3'];

/**
 * Atajos de iOS (redesign §9d): the ready-made Shortcuts to install with a
 * tap (InstallShortcuts), the key card (AutomationSection) for building one
 * by hand, how to build it in three steps, and the full guide. In the
 * Android app there are no Shortcuts: the same route holds Avisos del banco.
 */
export function ShortcutsScreen() {
  const t = useT();
  const back = useSettingsBack();
  if (BANK_NOTICES_ON) {
    return (
      <Screen title={t('bankNotices.title')} subtitle={t('bankNotices.intro')} back={back}>
        <NotificationsOffNotice />
        <BankNoticesSection />
      </Screen>
    );
  }
  return (
    <Screen title={t('set.shortcuts')} subtitle={t('set.shortcutsIntro')} back={back}>
      {/* Without push the Shortcut can't confirm what it logged. */}
      <NotificationsOffNotice />
      <InstallShortcuts />

      <AutomationSection />

      {/* Each key and its last use, to delete the ones no longer used (audit 2026-12-14, D9). */}
      <ShortcutKeysSection />

      <SettingsGroup title={t('set.howToBuild')}>
        {STEPS.map((key, i) => (
          <div key={key} style={{ display: 'flex', gap: 12, padding: '12px 14px' }}>
            <span aria-hidden style={{
              width: 24, height: 24, borderRadius: 999, background: 'var(--q10-soft)', color: 'var(--q10-text)',
              fontWeight: 600, fontSize: 'var(--text-sm)', display: 'grid', placeItems: 'center', flex: 'none',
            }}>
              {i + 1}
            </span>
            <span style={{ fontSize: 'var(--text-base)', lineHeight: 1.45 }}>{t(key)}</span>
          </div>
        ))}
      </SettingsGroup>

    </Screen>
  );
}
