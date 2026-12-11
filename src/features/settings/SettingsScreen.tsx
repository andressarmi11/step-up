import { IconCoffee, IconHeart, IconLeaf, IconMusic, IconStar, IconSun } from '@tabler/icons-react';
import { AVATAR_COLORS, useAvatarStyle } from '@/lib/avatarStyle';
import { payDaysOf } from '@/domain/period/period';
import { runSafe } from '@/lib/runSafe';
import { BANK_NOTICES_ON } from '@/lib/bankNotifications';
import { useState } from 'react';
import { generalReminderRule } from '@/domain/reminders/schedule';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { SettingsSkeletonBody } from '@/components/ui/Skeleton';
import {
  IconBell, IconBolt, IconCalendar, IconCash, IconClock, IconCreditCard,
  IconBuildingBank, IconDatabase, IconFileText, IconLogout, IconMail, IconMoon, IconRepeat, IconRoute, IconTag, IconWorld,
  IconSparkles, IconHome,
} from '@tabler/icons-react';
import { feedbackHref } from '@/lib/feedback';
import { daysSinceReconcile, markOf } from '@/features/reconcile/marks';
import { Screen } from '@/components/ui/Screen';
import { Logo } from '@/components/ui/Logo';
import { localRepository } from '@/data/local/localRepository';
import { db } from '@/data/db';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { usePushNotifications } from '@/features/notifications/usePushNotifications';
import { useSession } from '@/features/auth/useSession';
import { useLanguage } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { displayMonthOf } from '@/domain/period/display';
import { todayISO } from '@/lib/todayISO';
import type { Settings } from '@/domain/types';
import { useAssistantEnabled } from '@/features/savings/assistant/useAssistant';
import { RowChevron, SettingsGroup, SettingsRow } from './ui';
import { LanguageSheet } from './LanguageSheet';
import { HomeViewSheet } from './HomeViewSheet';
import { useNavBarLabel } from './NavBarSection';
import { LogoutSheet } from './LogoutSheet';
import { requestTour } from '@/features/tour/tourFlag';

const HOME_VIEW_LABEL: Record<NonNullable<Settings['homeView']>, TextKey> = {
  summary: 'home.viewSummary', list: 'home.viewList', calendar: 'home.viewCalendar',
};

const THEME_LABEL: Record<Settings['theme'], TextKey> = {
  system: 'settings.themeSystem',
  light: 'settings.themeLight',
  dark: 'settings.themeDark',
};

const ICON = { size: 17, stroke: 1.9 } as const;

/** Presupuestos' three bars, the prototype's own (the same as the Análisis tab). */
function BarsIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 20V11M12 20V4M19 20v-7" />
    </svg>
  );
}

/**
 * Settings as an iOS-style grouped list (redesign §7). Every row opens its
 * own screen (ajustes/*) or a sheet (language, theme, sign out); the logic
 * behind each one is the section that used to be expanded here.
 */
export function SettingsScreen({ asNav = false }: {
  /**
   * Desktop (§9g 2c): the same groups and rows as the left-hand navigation
   * of a two-column Ajustes, with the open sub-screen on the right. Rows
   * drop their values and chevrons (the detail is right beside them), and
   * Idioma and Tema open the shared preferences panel instead of a sheet.
   */
  asNav?: boolean;
} = {}) {
  const { language, t } = useLanguage();
  const { session } = useSession();
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  const aiOn = useAssistantEnabled();
  // This month's budgets, by the pay-cycle month's name like the Budgets screen.
  const { y: year, m: month } = displayMonthOf(todayISO(), settings ? payDaysOf(settings) : undefined);
  const counts = useLiveQuery(async () => ({
    categories: (await db.categories.toArray()).filter((c) => !c.isArchived).length,
    methods: await db.paymentMethods.count(),
    recurring: await db.recurringRules.count(),
    budgets: (await localRepository.listBudgets(year, month)).filter((b) => b.amount > 0).length,
  }), [year, month]);
  const [sheet, setSheet] = useState<'language' | 'logout' | 'home' | null>(null);
  const navBarLabel = useNavBarLabel();
  const push = usePushNotifications();
  const navigate = useNavigate();

  if (!settings) return asNav ? null : <Screen title={t('settings.title')}><SettingsSkeletonBody /></Screen>;

  const cloud = isSupabaseConfigured() && !!session;
  const name = settings.displayName.trim();
  const payValue = settings.payDays.length > 1
    ? fill(t('set.payDaysTwo'), { a: settings.payDays[0]!, b: settings.payDays[1]! })
    : fill(t('set.payDaysOne'), { a: settings.payDays[0] ?? 1 });
  const rule = generalReminderRule(settings);
  const days = rule.days;
  const reminderValue = rule.mode === 'sameDay' || days === 0 ? t('set.sameDay')
    : days === 1 ? t('set.oneDayBefore') : fill(t('set.nDaysBefore'), { n: days });
  // Cuadre con el banco: once a month is the rhythm (propuesta 6).
  const squared = daysSinceReconcile(markOf(settings), todayISO());
  const reconcileValue = squared === null ? t('reconcile.rowNever') : squared > 30 ? t('reconcile.rowDue') : t('reconcile.rowOk');

  // In the desktop navigation a row is just its icon and label.
  const row = (props: Parameters<typeof SettingsRow>[0]) => (
    <SettingsRow {...props} value={asNav ? undefined : props.value} chevron={asNav ? false : props.chevron} />
  );

  const content = (<>
      <Link
        to="/ajustes/cuenta"
        aria-label={fill(t('set.profileOf'), { name: name || t('set.profile') })}
        style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: 14, textDecoration: 'none',
          background: 'var(--surface)', borderRadius: 14, color: 'var(--text)',
        }}
      >
        <Avatar name={name} size={asNav ? 36 : 50} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontWeight: 600, fontSize: 'var(--text-lg)' }}>{name || t('set.profile')}</span>
          <span style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {cloud ? session!.user.email : t('set.localOnlyShort')}
          </span>
          {cloud && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-xs)', color: 'var(--text-faint)', marginTop: 2 }}>
              <span aria-hidden style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--positive)' }} />
              {t('cloud.syncedOk')}
            </span>
          )}
        </span>
        {!asNav && <RowChevron />}
      </Link>

      <SettingsGroup title={t('set.yourMoney')}>
        {row({ icon: <IconCalendar {...ICON} />, tint: 'var(--q25)', label: t('settings.howYouGetPaid'),
          value: payValue, to: '/ajustes/pagos' })}
        {row({ icon: <IconCreditCard {...ICON} />, tint: 'var(--positive)', label: t('methods.title'),
          value: counts ? String(counts.methods) : '', to: '/ajustes/metodos' })}
        {row({ icon: <IconBuildingBank {...ICON} />, tint: 'var(--q25)', label: t('reconcile.title'),
          value: reconcileValue, to: '/ajustes/cuadre' })}
        {row({ icon: <IconTag {...ICON} />, tint: 'var(--q10)', label: t('categories.title'),
          value: counts ? String(counts.categories) : '', to: '/ajustes/categorias' })}
        {row({ icon: <BarsIcon />, tint: 'var(--committed)', label: t('budgets.title'),
          value: counts ? (counts.budgets ? String(counts.budgets) : t('set.none')) : '', to: '/ajustes/presupuestos' })}
        {row({ icon: <IconRepeat {...ICON} />, tint: 'var(--cat-suscripciones)', label: t('recurring.title'),
          value: counts ? String(counts.recurring) : '', to: '/ajustes/recurrentes' })}
      </SettingsGroup>

      <SettingsGroup title={t('set.inboxGroup')}>
        {row({ icon: <IconBolt {...ICON} />, tint: 'var(--danger)', label: t(BANK_NOTICES_ON ? 'bankNotices.title' : 'set.shortcuts'), to: '/ajustes/atajos' })}
        {row({ icon: <IconClock {...ICON} />, tint: 'var(--cat-hogar)', label: t('settings.reminders'),
          value: reminderValue, to: '/ajustes/recordatorios' })}
        {row({ icon: <IconBell {...ICON} />, tint: 'var(--warning)', label: t('notifications.title'),
          value: push.state === 'granted' ? t('set.notifyOn') : t('set.notifyOff'), to: '/ajustes/notificaciones' })}
      </SettingsGroup>

      <SettingsGroup title={t('set.preferences')}>
        {/* How Inicio shows the movements (1.37.0). The phone's Inicio only: desktop has its own layout. */}
        {!asNav && row({ icon: <IconHome {...ICON} />, tint: 'var(--q10)', label: t('nav.home'),
          value: t(HOME_VIEW_LABEL[settings.homeView ?? 'summary']), onClick: () => setSheet('home') })}
        {!asNav && row({ icon: <IconMoon {...ICON} />, tint: 'var(--gray-800)', label: t('settings.themeAndBar'),
          value: `${t(THEME_LABEL[settings.theme])} · ${navBarLabel}`, to: '/ajustes/tema' })}
        {row(asNav
          ? { icon: <IconWorld {...ICON} />, tint: 'var(--q10)', label: t('desk.langTheme'), to: '/ajustes/preferencias' }
          : { icon: <IconWorld {...ICON} />, tint: 'var(--q10)', label: t('settings.language'),
              value: language === 'en' ? 'English' : 'Español', onClick: () => setSheet('language') })}
        {row({ icon: <IconCash {...ICON} />, tint: 'var(--positive)', label: t('settings.currency'),
          value: settings.currency, to: '/ajustes/moneda' })}
        {row({ icon: <IconSparkles {...ICON} />, tint: 'var(--q10)', label: t('ai.privacyTitle'),
          value: t(aiOn === false ? 'set.aiOff' : 'set.aiOn'), to: '/ajustes/ai' })}
      </SettingsGroup>

      <SettingsGroup title={t('set.advanced')}>
        {row({ icon: <IconDatabase {...ICON} />, tint: 'var(--gray-500)', label: t('settings.yourData'),
          value: t('set.exportImport'), to: '/ajustes/datos' })}
        {row({ icon: <IconFileText {...ICON} />, tint: 'var(--gray-500)', label: t('settings.legal'),
          to: '/ajustes/legal' })}
        {row({ icon: <IconMail {...ICON} />, tint: 'var(--q10)', label: t('feedback.row'), chevron: false,
          onClick: () => window.location.assign(feedbackHref(t('feedback.subject'), t('feedback.question'), t('settings.title'), { version: t('feedback.version'), platform: t('feedback.platform'), screen: t('feedback.screen') })) })}
        {/* The tour lives on the phone's Inicio; desktop shows the landing. */}
        {!asNav && row({ icon: <IconRoute {...ICON} />, tint: 'var(--q10)', label: t('set.replayTour'),
          onClick: () => { requestTour(); navigate('/'); } })}
      </SettingsGroup>

      {cloud && (
        <SettingsGroup>
          {row({ icon: <IconLogout {...ICON} />, tint: 'var(--danger)', label: t('cloud.signOut'), danger: true,
            chevron: false, onClick: () => setSheet('logout') })}
        </SettingsGroup>
      )}

      <div style={{ display: 'flex', justifyContent: 'center', margin: '22px 0 0' }}><Logo size={28} /></div>
      <p className="figures" style={{ textAlign: 'center', fontSize: 'var(--text-xs)', color: 'var(--text-faint)', margin: '8px 0 0' }}>
        Step up™ v{import.meta.env.VITE_APP_VERSION as string} · © 2026
      </p>

      {sheet === 'language' && <LanguageSheet onClose={() => setSheet(null)} />}
      {sheet === 'home' && (
        <HomeViewSheet
          value={settings.homeView ?? 'summary'}
          onChange={(homeView) => void runSafe(() => localRepository.saveSettings({ ...settings, homeView }))}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'logout' && <LogoutSheet email={session?.user.email ?? ''} onClose={() => setSheet(null)} />}
  </>);

  if (asNav) return <nav aria-label={t('desk.settingsNav')}>{content}</nav>;
  return <Screen title={t('settings.title')}>{content}</Screen>;
}

/** Initials ("AP") in a solid --q10 disc (Esencial): the profile card (50px) and the profile screen (84px). */
export function Avatar({ name, size }: { name: string; size: number }) {
  const look = useAvatarStyle();
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initial = (words.length > 1 ? words[0]!.charAt(0) + words[words.length - 1]!.charAt(0) : words[0]?.charAt(0) ?? '·').toUpperCase();
  const Symbol = AVATAR_ICON[look.symbol];
  const fill = AVATAR_COLORS[look.color];
  return (
    <span aria-hidden style={{
      width: size, height: size, borderRadius: size / 2, flex: 'none', display: 'grid', placeItems: 'center',
      background: fill, color: look.color === 0 ? 'var(--on-action)' : 'var(--on-accent)', fontWeight: 600, letterSpacing: '.01em',
      fontSize: size <= 36 ? 'var(--fs-15)' : Math.round(size * 0.36),
    }}>
      {look.mode === 'symbol' ? <Symbol size={Math.round(size * 0.5)} stroke={1.9} /> : initial}
    </span>
  );
}

export const AVATAR_ICON = {
  star: IconStar, heart: IconHeart, leaf: IconLeaf, bolt: IconBolt, moon: IconMoon, sun: IconSun, music: IconMusic, coffee: IconCoffee,
} as const;
