import { describe, expect, it } from 'vitest';

/**
 * Esencial (F-12): amber (--q25) is the quincena del 25 and Hoy, plus the
 * warnings that still use it. This list is every file allowed to touch it;
 * a new file using amber has to be added here on purpose, not by accident.
 */
const ALLOWED = [
    '/src/app/Sidebar.tsx',
    '/src/components/ui/ConfirmSheet.tsx',
    '/src/components/ui/Notice.tsx',
    '/src/components/ui/PasswordStrength.tsx',
    '/src/components/ui/TabBar.tsx',
    '/src/features/analytics/ChartManager.tsx',
    '/src/features/calendar/CalendarView.tsx',
    '/src/features/credit-card/CreditCardScreen.tsx',
    '/src/features/dashboard/DashboardScreen.tsx',
    // Today's tick and day in Inicio's hero (rediseño minimalista).
    '/src/features/dashboard/HomeHero.tsx',
    '/src/features/auth/SignInScreen.tsx', // the login cover's today (2026-12-10)
    '/src/features/dashboard/HomeSkeleton.tsx',
    '/src/features/dashboard/PeriodClosing.tsx',
    '/src/features/inbox/InboxFields.tsx',
    '/src/features/movement/NewMovementSheet.tsx',
    '/src/features/payment-methods/PaymentMethodForm.tsx',
    '/src/features/savings/HelpMeSaveScreen.tsx',
    '/src/features/savings/PlanCard.tsx',
    '/src/features/savings/assistant/AssistantChat.tsx',
    '/src/features/settings/GlassSheetsSection.tsx',
    // Grafito's thumbnail: its strip of days has today in amber (look.ts).
    '/src/features/settings/LookSection.tsx',
    '/src/features/settings/PayDaysScreen.tsx',
    '/src/features/settings/SettingsLayout.tsx',
    '/src/features/settings/SettingsScreen.tsx',
    '/src/features/shared/Forms.tsx',
    '/src/features/shared/GroupParts.tsx',
    '/src/features/shared/SharedHomeCard.tsx',
    '/src/features/shared/SharedList.tsx',
    '/src/features/shared/SplitSection.tsx',
    '/src/features/transactions/TransactionForm.tsx',
    // The payment period's colour on a card echo and its payment day (2026-11-23).
    '/src/features/transactions/TransactionsScreen.tsx',
    '/src/features/trips/TripSheet.tsx',
    '/src/features/trips/TripsScreen.tsx',
];

const SOURCES = import.meta.glob<string>('/src/{app,components,features}/**/*.tsx', { query: '?raw', import: 'default', eager: true });

describe('amber stays for the quincena and Hoy', () => {
  it('only the listed files use --q25', () => {
    const users = Object.entries(SOURCES).filter(([, s]) => s.includes('--q25')).map(([p]) => p).sort();
    expect(users.filter((p) => !ALLOWED.includes(p))).toEqual([]);
  });
});
