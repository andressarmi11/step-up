import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { TabBar } from '@/components/ui/TabBar';
import { InstallBanner } from '@/components/ui/InstallBanner';
import { UpdateNotice } from '@/features/update/UpdateNotice';
import { InboxProvider } from '@/features/inbox/InboxProvider';
import { ToastHost } from '@/components/ui/Toast';
import { ConfirmHost } from '@/components/ui/ConfirmSheet';
import { usePlanEndNotice } from '@/features/savings/usePlanEndNotice';
import { SyncIndicator } from '@/components/ui/SyncIndicator';
import { PullToRefresh } from '@/components/ui/PullToRefresh';
import { AuthGate } from '@/features/auth/AuthGate';
import { OnboardingGate } from '@/features/onboarding/OnboardingGate';
import { useCloudSync } from '@/data/sync/useCloudSync';
import { useMoneyFormat } from './useMoneyFormat';
import { useTheme } from './useTheme';
import { useBreakpoint } from './useBreakpoint';
import { Sidebar } from './Sidebar';
import { isSearchShortcut, requestSearchFocus } from './searchFocus';
import { usePendingJoin } from '@/features/shared/pendingJoin';
import { useCarryOver } from '@/features/dashboard/useCarryOver';
import { useBudgetAlerts } from '@/features/budgets/useBudgetAlerts';
import { useCardAlerts } from '@/features/credit-card/useCardAlerts';
import { useClosingNotice } from '@/features/dashboard/PeriodClosing';
import { useBankNoticesGuard } from '@/features/settings/bankNotices';

/**
 * Order of the layers, and why that order:
 *   AuthGate       — without a session there's nothing to show.
 *   useCloudSync   — pulls the account data down BEFORE deciding anything else.
 *   OnboardingGate — only asks for the initial setup if, after pulling,
 *                    it's still missing. Otherwise a new phone would
 *                    ask for name and currency again every time.
 */
export function AppLayout() {
  useTheme();
  return (
    <AuthGate>
      <AppShell />
    </AuthGate>
  );
}

function AppShell() {
  const { status, error, firstSyncDone, ownDataChecked, sync } = useCloudSync();
  // A pull that finished (not just the first attempt, which also ends offline):
  // only then does the Buzón record anything on its own (reglas, mesa A1).
  const [pulled, setPulled] = useState(false);
  useEffect(() => { if (status === 'ok') setPulled(true); }, [status]);
  useMoneyFormat();
  // One tree for every size (§9g): the phone gets the floating tab bar,
  // a tablet the same bar as a side rail, a desktop the sidebar.
  const breakpoint = useBreakpoint();
  const desktop = breakpoint === 'desktop';
  const navigate = useNavigate();
  usePlanEndNotice();
  usePendingJoin();
  useCarryOver(firstSyncDone);
  useBudgetAlerts(firstSyncDone);
  useCardAlerts(firstSyncDone);
  useClosingNotice(firstSyncDone);
  useBankNoticesGuard();
  const { pathname } = useLocation();

  // ⌘K / Ctrl+K: the Movimientos search, which on desktop lives in Inicio.
  useEffect(() => {
    if (!desktop) return;
    function onKey(e: KeyboardEvent) {
      if (!isSearchShortcut(e)) return;
      e.preventDefault();
      if (pathname !== '/') navigate('/');
      requestSearchFocus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desktop, pathname, navigate]);

  return (
    <OnboardingGate waiting={!firstSyncDone} ownDataChecked={ownDataChecked}>
      {/* The inbox (BANDEJA.md): no banner any more. Inicio shows its button
          and its card; a notification's ?revisar=<id> opens it from here. */}
      <InboxProvider synced={pulled}>
        {/* 100dvh, not 100%: on iOS a % height resolves against the large
            viewport and ignores that the Safari bar appears and disappears, so
            short screens ended up without scroll and with the bottom bar floating
            above the toolbar. dvh follows the real viewport. On the phone one
            pixel more, so every screen scrolls, even a short Inicio: iOS (the
            installed app too) still left the bar floating on pages that didn't. */}
        <div className="app-shell" style={{ minHeight: breakpoint === 'phone' ? 'calc(100dvh + 1px)' : '100dvh', display: 'flex', flexDirection: 'column' }}>
          {desktop && <Sidebar status={status} />}
          <main
            className="app-main"
            style={{
              flex: 1,
              minWidth: 0,
              // No global brand bar any more (redesign §8): Inicio has its own
              // header and the other screens their large title. So the notch
              // is padded here.
              paddingTop: desktop ? 'calc(var(--safe-top) + 28px)' : 'calc(var(--safe-top) + var(--gap-l))',
              // Phone: 12 gap + 62 floating tab bar + breathing room, so
              // nothing ends up under the pill or the +. Wider screens have
              // no bar at the bottom.
              paddingBottom: breakpoint === 'phone' ? 'calc(var(--safe-bottom) + 110px)' : 'calc(var(--safe-bottom) + 36px)',
            }}
          >
            <InstallBanner />
            <UpdateNotice />
            {/* No LegalFooter here: legal lives in Ajustes → Legal and in
                LegalLayout, not under every screen. */}
            <Outlet />
          </main>
          {!desktop && <TabBar />}
          <PullToRefresh syncing={!desktop && status === 'sincronizando'} />
          <SyncIndicator status={status} error={error} onReintentar={() => void sync(true)} />
          <ToastHost />
          <ConfirmHost />
        </div>
      </InboxProvider>
    </OnboardingGate>
  );
}
