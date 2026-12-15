import { Suspense, lazy, type ComponentType } from 'react';
import { Navigate, createBrowserRouter, useLocation } from 'react-router-dom';
import { AppLayout } from './AppLayout';
import { LegalLayout } from './LegalLayout';
import { ErrorBoundary } from './ErrorBoundary';
import { DashboardScreen } from '@/features/dashboard/DashboardScreen';
import { AnalyticsSkeleton, SpinnerScreen } from '@/components/ui/Skeleton';
import { LegalRedirect, PreferencesScreen, SettingsIndex, SettingsLayout } from '@/features/settings/SettingsLayout';
import { useBreakpoint } from './useBreakpoint';

// Secondary screens load on first visit, not with the app (audit C-14).
const named = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const ThemeScreen = named(() => import('@/features/settings/ThemeScreen'), 'ThemeScreen');
const ProfileScreen = named(() => import('@/features/settings/ProfileScreen'), 'ProfileScreen');
const ChangePasswordScreen = named(() => import('@/features/settings/ChangePasswordScreen'), 'ChangePasswordScreen');
const DeleteAccountScreen = named(() => import('@/features/settings/DeleteAccountScreen'), 'DeleteAccountScreen');
const CurrencyScreen = named(() => import('@/features/settings/CurrencyScreen'), 'CurrencyScreen');
const PayDaysScreen = named(() => import('@/features/settings/PayDaysScreen'), 'PayDaysScreen');
const RemindersScreen = named(() => import('@/features/settings/RemindersScreen'), 'RemindersScreen');
const NotificationsScreen = named(() => import('@/features/settings/NotificationsScreen'), 'NotificationsScreen');
const ShortcutsScreen = named(() => import('@/features/settings/ShortcutsScreen'), 'ShortcutsScreen');
const AssistantSettingsScreen = named(() => import('@/features/settings/AssistantSettingsScreen'), 'AssistantSettingsScreen');
const DataScreen = named(() => import('@/features/settings/DataScreen'), 'DataScreen');
const CategoriesScreen = named(() => import('@/features/categories/CategoriesScreen'), 'CategoriesScreen');
const PaymentMethodsScreen = named(() => import('@/features/payment-methods/PaymentMethodsScreen'), 'PaymentMethodsScreen');
const ReconcileScreen = named(() => import('@/features/reconcile/ReconcileScreen'), 'ReconcileScreen');
const RecurringRulesScreen = named(() => import('@/features/recurring/RecurringRulesScreen'), 'RecurringRulesScreen');
const CreditCardScreen = named(() => import('@/features/credit-card/CreditCardScreen'), 'CreditCardScreen');
const BudgetsScreen = named(() => import('@/features/budgets/BudgetsScreen'), 'BudgetsScreen');
// Movimientos: its own chunk since 1.52 (the first one hit its size limit).
const TransactionsScreen = named(() => import('@/features/transactions/TransactionsScreen'), 'TransactionsScreen');
const TripsScreen = named(() => import('@/features/trips/TripsScreen'), 'TripsScreen');
const LoansScreen = named(() => import('@/features/loans/LoansScreen'), 'LoansScreen');
const SharedScreen = named(() => import('@/features/shared/SharedScreen'), 'SharedScreen');
const LegalDocScreen = named(() => import('@/features/legal/LegalScreen'), 'LegalDocScreen');
const LegalIndexScreen = named(() => import('@/features/legal/LegalScreen'), 'LegalIndexScreen');
const LegalPanelScreen = named(() => import('@/features/legal/LegalScreen'), 'LegalPanelScreen');
// Opened now and then (audit FE-10): Por revisar's full list and an invite link.
const ReviewScreen = named(() => import('@/features/inbox/ReviewScreen'), 'ReviewScreen');
const JoinScreen = named(() => import('@/features/shared/JoinScreen'), 'JoinScreen');
// ¿Me alcanza? and Cómo llegas al 25 (1.48.0), from Inicio.
const AffordScreen = named(() => import('@/features/forecast/AffordScreen'), 'AffordScreen');
const ReachScreen = named(() => import('@/features/forecast/ReachScreen'), 'ReachScreen');

// Análisis is the biggest screen (charts drawn by hand, Excel export) and
// has its own skeleton: its own chunk, off the app's initial load.
const AnalyticsScreen = lazy(() =>
  import('@/features/analytics/AnalyticsScreen').then((m) => ({ default: m.AnalyticsScreen })),
);

/**
 * On desktop Movimientos is already on screen, embedded in Inicio (§9g), so
 * /movimientos lands there — keeping the query, so ?nuevo=1, ?tipo=ingreso,
 * ?texto= and ?vista=calendario (iOS Shortcuts, the + menu, old links) still
 * do what they did.
 */
function MovimientosRoute() {
  const desktop = useBreakpoint() === 'desktop';
  const { search } = useLocation();
  if (desktop) return <Navigate to={{ pathname: '/', search }} replace />;
  return <Suspense fallback={<LazyFallback />}><TransactionsScreen /></Suspense>;
}

/** Screens without their own skeleton: the spinning circle while their code arrives. */
function LazyFallback() {
  return <SpinnerScreen />;
}

export const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <ErrorBoundary><AppLayout /></ErrorBoundary>,
      children: [
        { index: true, element: <DashboardScreen /> },
        { path: 'movimientos', element: <MovimientosRoute /> },
        // The calendar is a view of Movimientos now. The old path stays so
        // bookmarks and notifications that point to it keep working.
        { path: 'calendario', element: <Navigate to="/movimientos?vista=calendario" replace /> },
        {
          path: 'analisis',
          element: <ErrorBoundary><Suspense fallback={<AnalyticsSkeleton />}><AnalyticsScreen /></Suspense></ErrorBoundary>,
          // "Ayúdame a ahorrar": AnalyticsScreen draws it (useMatch), over itself
          // on the phone and in its place on desktop; a child route keeps the
          // screen mounted, so the period chosen survives opening the plan.
          children: [{ path: 'ahorrar', element: null }, { path: 'suscripciones', element: null }, { path: 'radar', element: null }, { path: 'renta', element: null }],
        },
        {
          // Settings sub-screens (redesign §7): each a thin wrapper around the
          // section that used to be expanded on the long Settings page. On a
          // phone each one is pushed; on desktop SettingsLayout shows them in
          // the right-hand panel beside the list (§9g 2c).
          path: 'ajustes',
          element: <SettingsLayout />,
          children: [
            { index: true, element: <SettingsIndex /> },
            { path: 'cuenta', element: <Suspense fallback={<LazyFallback />}><ProfileScreen /></Suspense> },
            { path: 'cuenta/contrasena', element: <Suspense fallback={<LazyFallback />}><ChangePasswordScreen /></Suspense> },
            { path: 'cuenta/eliminar', element: <Suspense fallback={<LazyFallback />}><DeleteAccountScreen /></Suspense> },
            { path: 'preferencias', element: <PreferencesScreen /> },
            { path: 'tema', element: <Suspense fallback={<LazyFallback />}><ThemeScreen /></Suspense> },
            { path: 'moneda', element: <Suspense fallback={<LazyFallback />}><CurrencyScreen /></Suspense> },
            { path: 'pagos', element: <Suspense fallback={<LazyFallback />}><PayDaysScreen /></Suspense> },
            { path: 'notificaciones', element: <Suspense fallback={<LazyFallback />}><NotificationsScreen /></Suspense> },
            { path: 'recordatorios', element: <Suspense fallback={<LazyFallback />}><RemindersScreen /></Suspense> },
            { path: 'atajos', element: <Suspense fallback={<LazyFallback />}><ShortcutsScreen /></Suspense> },
            { path: 'ai', element: <Suspense fallback={<LazyFallback />}><AssistantSettingsScreen /></Suspense> },
            { path: 'datos', element: <Suspense fallback={<LazyFallback />}><DataScreen /></Suspense> },
            { path: 'categorias', element: <Suspense fallback={<LazyFallback />}><CategoriesScreen /></Suspense> },
            { path: 'metodos', element: <Suspense fallback={<LazyFallback />}><PaymentMethodsScreen /></Suspense> },
            { path: 'cuadre', element: <Suspense fallback={<LazyFallback />}><ReconcileScreen /></Suspense> },
            { path: 'recurrentes', element: <Suspense fallback={<LazyFallback />}><RecurringRulesScreen /></Suspense> },
            { path: 'presupuestos', element: <Suspense fallback={<LazyFallback />}><BudgetsScreen /></Suspense> },
            { path: 'legal', element: <Suspense fallback={<LazyFallback />}><LegalRedirect><LegalPanelScreen /></LegalRedirect></Suspense> },
            { path: 'legal/:slug', element: <Suspense fallback={<LazyFallback />}><LegalRedirect><LegalPanelScreen /></LegalRedirect></Suspense> },
          ],
        },
        { path: 'tarjeta', element: <Suspense fallback={<LazyFallback />}><CreditCardScreen /></Suspense> },
        { path: 'me-alcanza', element: <Suspense fallback={<LazyFallback />}><AffordScreen /></Suspense> },
        { path: 'como-llegas', element: <Suspense fallback={<LazyFallback />}><ReachScreen /></Suspense> },
        { path: 'revisar', element: <Suspense fallback={<LazyFallback />}><ReviewScreen /></Suspense> },
        // Viajes (VIAJES.md): the list, and one trip.
        { path: 'viajes', element: <Suspense fallback={<LazyFallback />}><TripsScreen /></Suspense> },
        { path: 'viajes/:id', element: <Suspense fallback={<LazyFallback />}><TripsScreen /></Suspense> },
        // Préstamos (PRESTAMOS.md).
        { path: 'prestamos', element: <Suspense fallback={<LazyFallback />}><LoansScreen /></Suspense> },
        // Cuentas compartidas (COMPARTIDAS.md): one route so the screen stays
        // mounted while you move inside it; SharedScreen reads the rest.
        { path: 'compartidas/*', element: <Suspense fallback={<LazyFallback />}><ErrorBoundary><SharedScreen /></ErrorBoundary></Suspense> },
        // An invite link (stepup-finance.com/u/<code>): inside AppLayout, so it
        // asks to sign in first.
        { path: 'u/:code', element: <Suspense fallback={<LazyFallback />}><JoinScreen /></Suspense> },
        // An old or mistyped link goes to Inicio, never the router's
        // developer 404 page (audit 2026-12-11, FE-11).
        { path: '*', element: <Navigate to="/" replace /> },
      ],
    },
    // Legal lives OUTSIDE AppLayout, i.e. outside AuthGate and
    // OnboardingGate, on purpose: the terms and the privacy policy
    // need to be readable BEFORE creating an account. Putting them behind
    // login is asking someone to accept something they can't see.
    {
      path: '/legal',
      element: <ErrorBoundary><LegalLayout /></ErrorBoundary>,
      children: [
        { index: true, element: <Suspense fallback={<LazyFallback />}><LegalIndexScreen /></Suspense> },
        { path: ':slug', element: <Suspense fallback={<LazyFallback />}><LegalDocScreen /></Suspense> },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL },
);
