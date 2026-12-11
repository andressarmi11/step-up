import { Suspense, lazy, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { localRepository } from '@/data/local/localRepository';
import { useLocation } from 'react-router-dom';
import { HomeSkeleton } from '@/features/dashboard/HomeSkeleton';
import { AnalyticsSkeletonBody, MovementsSkeletonBody, SettingsSkeletonBody, SpinnerScreen } from '@/components/ui/Skeleton';
import { useT } from '@/i18n/language';

// Only the first open needs it: loaded on demand, so the first chunk stays under 1200 kB.
const OnboardingScreen = lazy(() => import('./OnboardingScreen').then((m) => ({ default: m.OnboardingScreen })));

/**
 * Shows the initial setup the first time, and never again.
 *
 * `waiting` is set by AppShell while it pulls the account data down: without
 * it, a new device would ask for name and currency again during
 * the second the first sync takes.
 */
export function OnboardingGate({ waiting, ownDataChecked, children }: {
  waiting: boolean;
  /** This device already holds the signed-in account's data (see useCloudSync). */
  ownDataChecked: boolean;
  children: ReactNode;
}) {
  const settings = useLiveQuery(() => localRepository.getSettings(), []);

  /**
   * The last known settings are kept around.
   *
   * useLiveQuery returns undefined while it re-queries, and that happens
   * on ANY write to Dexie — for example the recurring-rule materialization
   * that runs on startup. Without this, that instant would render
   * <Cargando/>, unmounting OnboardingScreen and with it its local state:
   * you'd be on step 3 and go back to step 1, with the name already typed.
   *
   * It only covers the gap between queries; the first time `settings` really
   * is undefined and the loading screen shows up as it should.
   */
  // State adjustment DURING render, not in a useEffect: the effect
  // runs after painting, so it would arrive a render late and the gap
  // —exactly the one that needs covering— would still unmount the screen. React
  // supports calling a component's own setter during render: it retries
  // before committing anything.
  const [lastKnown, setUltimaConocida] = useState(settings);
  if (settings && settings !== lastKnown) setUltimaConocida(settings);
  const currentPlan = settings ?? lastKnown;

  /**
   * Once the initial setup is ON SCREEN, it never gets removed.
   *
   * `waiting` turns true every time a sync cycle starts, not
   * just the first one. Without this lock, a sync triggered mid
   * process —coming back to the tab, for example— would show <Cargando/>,
   * unmount OnboardingScreen and with it the step you were on: you'd be back at
   * the first one with the name already typed.
   *
   * What `waiting` does protect is preserved: on a new device,
   * BEFORE showing anything, it waits for the account to come down so it doesn't
   * ask for name and currency again.
   */
  const needsSetup = !!currentPlan && currentPlan.onboardedAt === null;
  /**
   * The app opens without waiting for the pull when this phone already has
   * the account set up: pull-to-refresh reloads the whole app, and covering
   * whatever tab you were on with Inicio's skeleton until the network answered
   * was the bug (esqueleto-carga/plan-pestanas). The spinner on top says it's
   * still syncing. Only a new device (or one just wiped for another account)
   * waits, so it never asks for name and currency again.
   */
  const ready = !!currentPlan && (!waiting || (ownDataChecked && currentPlan.onboardedAt !== null));
  const [opened, setOpened] = useState(false);
  if (ready && !opened) setOpened(true);

  if (!currentPlan || (!opened && !ready)) return <Loading />;
  if (needsSetup) return <Suspense fallback={<SpinnerScreen />}><OnboardingScreen settings={currentPlan} /></Suspense>;
  return <>{children}</>;
}

/** Loading on a new device: the skeleton of the tab you opened, the circle anywhere else. */
function Loading() {
  const t = useT();
  const { pathname, search } = useLocation();
  if (pathname === '/') return <HomeSkeleton />;
  const tab = pathname === '/movimientos' || pathname === '/calendario'
    ? { title: t('transactions.title'), body: <MovementsSkeletonBody calendar={pathname === '/calendario' || search.includes('vista=calendario')} /> }
    : pathname === '/analisis'
      ? { title: t('analytics.title'), body: <AnalyticsSkeletonBody /> }
      : pathname === '/ajustes' || pathname === '/ajustes/'
        ? { title: t('settings.title'), body: <SettingsSkeletonBody /> }
        : null;
  return (
    <div style={{ minHeight: '100dvh', paddingTop: 'calc(var(--safe-top) + var(--gap-l))' }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 var(--gap-l)' }}>
        {tab ? (<>
          <h1 style={{ margin: '8px 0 16px', fontSize: 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 'var(--lh-tight)' }}>{tab.title}</h1>
          {tab.body}
        </>) : <SpinnerScreen />}
      </div>
    </div>
  );
}
