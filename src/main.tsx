import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import { useBreakpoint } from './app/useBreakpoint';
import { LanguageProvider, initialLanguage, loadLanguage } from './i18n/language';
import { ensureSeedData } from './data/local/seed';
import { materializeRecurringRules } from './data/local/materialize';
import './styles/index.css';
import { applyNavBar } from './lib/navBar';
import { applyLook } from './lib/look';
import { applyGlassSheets } from './lib/glassSheets';
import { applyTextSize } from './lib/textSize';
import { rememberPendingJoin } from './features/shared/pendingJoin';
import { IS_NATIVE, listenToAppLinks } from './lib/native';
import { isAppLink } from './features/landing/appLink';
import { watchUnhandledRejections } from './lib/reportError';
import { startServiceWorker } from './lib/swUpdate';

// The tab bar's transparency (BARRA.md), before React paints anything.
// A failure nobody caught reaches the Worker's logs (audit OPS-5).
watchUnhandledRejections();
applyLook();
applyNavBar();
applyGlassSheets();
// Texto Normal / Grande (FE-4): <html>'s font-size, before the first paint.
applyTextSize();
// An invite link opened before signing in: keep the code for after (JoinScreen).
rememberPendingJoin();
// In the Android/iOS app, stepup-finance.com links open inside it.
void listenToAppLinks();
// Web only: the service worker, waiting for "Recargar" on a new deploy (audit T-10).
if (!IS_NATIVE) startServiceWorker();

void ensureSeedData().then(() => materializeRecurringRules());
// The Android/iOS app: reminders on this phone get their notifications,
// lined up at start and again on every local change (audit C13).
if (IS_NATIVE) void import('./lib/nativeNotifications').then((n) => n.watchLocalReminders()).catch(() => {});
// The default window covers last month and ~3 ahead. When the
// user navigates further, each screen requests its month (ensureMonthMaterialized).

/**
 * Desktop (≥ 1100 px) shows only the landing, on every route (docs/LANDING.md).
 * The desktop app stays in the code, just not shown for now; the e2e builds
 * set VITE_DESKTOP_LANDING=off to keep testing it. Its own chunk, so phones
 * never download it. Never in the installed app (a tablet gets the app).
 */
const DESKTOP_LANDING = import.meta.env.VITE_DESKTOP_LANDING !== 'off' && !IS_NATIVE;
const Landing = lazy(() => import('./features/landing/Landing'));

// An invite or an auth email opened on a computer still lands in the app (appLink.ts).
const OPENED_FROM_APP_LINK = isAppLink(window.location.pathname, window.location.search + window.location.hash);

function Root() {
  const desktop = useBreakpoint() === 'desktop';
  if (DESKTOP_LANDING && desktop && !OPENED_FROM_APP_LINK) return <Suspense fallback={null}><Landing /></Suspense>;
  return <RouterProvider router={router} />;
}

// English is its own chunk (language.tsx): fetched before the first paint
// when it's the saved language, so nothing flashes in Spanish. Spanish
// resolves at once.
void loadLanguage(initialLanguage()).then(() => {
  // No pinch zoom (Root, 1.11.1): iOS Safari ignores user-scalable=no, so stop its gesture too.
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <LanguageProvider>
        <Root />
      </LanguageProvider>
    </React.StrictMode>,
  );
});
