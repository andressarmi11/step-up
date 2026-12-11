import { IconTile } from '@/components/ui/IconTile';
import { WhatsNew } from './WhatsNew';
import { payDaysOf } from '@/domain/period/period';
import { useLanguage, useT } from '@/i18n/language';
import { periodLabel } from './periodName';
import { fill } from '@/lib/dateLabels';
import { Logo, TradeMark } from '@/components/ui/Logo';
import { BigAmount } from '@/components/ui/BigAmount';
import { IconArrowDown, IconArrowUp, IconCheck, IconCreditCardOff, IconMailbox } from '@tabler/icons-react';
import { NowRow } from './NowRow';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { EmptyState } from '@/components/ui/EmptyState';
import { MonthNav, monthName, widestMonthLabel } from '@/components/ui/MonthNav';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { seedDemoTransactions } from '@/data/local/demoData';
import { ensureMonthMaterialized } from '@/data/local/materialize';
import { formatMoney, formatSigned } from '@/domain/money/format';
import { CategoryAvatar } from '@/components/ui/CategoryIcon';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import { calculateMonthBalance } from '@/domain/period/balance';
import { calculateMonthFlow } from '@/domain/totals/available';
import { balanceTotals } from '@/domain/totals/balanceTotals';
import { calculateOutstanding } from '@/domain/totals/outstanding';
import { unpaidBalances } from '@/domain/credit-card/availableCredit';
import { calculatePeriod, periodMonthOf, periodsOfMonth, rangeFromKey } from '@/domain/period/period';
import { daysLeft, displayMonth } from '@/domain/period/display';
import { daysLeftText } from '@/lib/daysLeftText';
import { shortRange } from '@/lib/formatShortDate';
import { withResolvedPeriods } from '@/domain/period/resolve';
import { shiftMonth } from '@/domain/dates';
import { shortDay } from '@/lib/formatShortDate';
import { todayISO, nowISO } from '@/lib/todayISO';
import { selectUpcoming, relevantDate } from './upcoming';
import { ToPaySheet } from './ToPaySheet';
import { haptic } from '@/lib/haptic';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { showToast } from '@/components/ui/Toast';
import { carriedFrom, countsInAnalytics, SAVINGS_CATEGORY_ID, type Transaction } from '@/domain/types';
import { EMPTY } from '@/lib/empty';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useBreakpoint } from '@/app/useBreakpoint';
import { SEARCH_INPUT_ID, consumeSearchFocus, onSearchFocusRequest } from '@/app/searchFocus';
import { QuickActions } from '@/components/ui/TabBar';
import { SharedHeaderButton } from '@/features/shared/SharedHomeCard';
import { NewMovementSheet } from '@/features/movement/NewMovementSheet';
import { PocketBar, PocketsSheet, usePocketEntries } from '@/features/pockets/PocketsSheet';
import { CurrentTripCard } from '@/features/trips/TripCard';
import { savingsChange, savingsDelta, savingsPlannedChange, savingsPlannedTotal, savingsTotal } from '@/domain/savings/total';
import { previousPeriodKey } from '@/domain/period/carry';
import { carryNote } from './periodName';
import { BudgetColumns, budgetColumns, summarizeColumns } from '@/features/analytics/BudgetColumns';
import { BudgetStats } from '@/features/budgets/BudgetStats';
import { TransactionsScreen } from '@/features/transactions/TransactionsScreen';
import { InboxButton } from '@/features/inbox/InboxButton';
import { InboxCard } from '@/features/inbox/InboxCard';
import { ArrivedAloneMark, ReminderMark } from '@/features/transactions/TransactionRow';
import { useReminderIds } from '@/features/notifications/useReminderIds';
import { GuidedTour } from '@/features/tour/GuidedTour';
import { isTourPending } from '@/features/tour/tourFlag';
import { IS_NATIVE } from '@/lib/native';
import { HomeSkeletonBody } from './HomeSkeleton';
import { dailyAllowance, dailySpending, everyday, payToSplit } from '@/domain/period/today';
import { useSharedState } from '@/features/shared/useShared';
import { SYSTEM_CONCEPTS } from '@/i18n/concepts';
import { HomeHero } from './HomeHero';
import { useLook } from '@/lib/look';
import { FirstSteps } from './FirstSteps';
import { CHANGED as PAY_SPLIT_CHANGED, PayStrip, readHandledPays } from './PaySplit';
import { CLOSING_CHANGED, ClosingStrip, movedAtClose, readClosingDone } from './PeriodClosing';

// Sheets that open a few times a month load when opened (audit FE-10).
const PaySplitSheet = lazy(() => import('./PaySplitSheet').then((m) => ({ default: m.PaySplitSheet })));
const ClosingSheet = lazy(() => import('./ClosingSheet').then((m) => ({ default: m.ClosingSheet })));
import { closingKey, periodClosing } from '@/domain/period/closing';
import { periodNameOf } from './periodName';
import { HomeMovements } from './HomeMovements';
import { isEmptyCarry } from '@/domain/types';
import { useAllTransactions } from '@/data/local/allTransactions';


export function DashboardScreen() {
  const [look] = useLook();
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [porPagarOpen, setPorPagarOpen] = useState(false);
  const [savingOpen, setSavingOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [carryOpen, setCarryOpen] = useState(false);
  // "Llegó tu pago": the pays already split or skipped on this device.
  const [handledPays, setHandledPays] = useState(readHandledPays);
  const [payOpen, setPayOpen] = useState(false);
  useEffect(() => {
    const refresh = () => setHandledPays(readHandledPays());
    window.addEventListener(PAY_SPLIT_CHANGED, refresh);
    return () => window.removeEventListener(PAY_SPLIT_CHANGED, refresh);
  }, []);
  // Cierre de quincena: the closes already decided on this device.
  const [closingDone, setClosingDone] = useState(readClosingDone);
  const [closingOpen, setClosingOpen] = useState(false);
  useEffect(() => {
    const refresh = () => setClosingDone(readClosingDone());
    window.addEventListener(CLOSING_CHANGED, refresh);
    return () => window.removeEventListener(CLOSING_CHANGED, refresh);
  }, []);
  const pocketEntries = usePocketEntries();
  // Welcome tour (TUTORIAL.md): owed after the initial setup or asked for
  // again from Ajustes. Its last button opens Nuevo movimiento.
  const [tourOn, setTourOn] = useState(isTourPending);
  const [firstOpen, setFirstOpen] = useState(false);
  const closeTour = useCallback((addFirst: boolean) => {
    setTourOn(false);
    if (addFirst) setFirstOpen(true);
  }, []);
  // The Android/iOS app asks for notifications once, after the tour.
  useEffect(() => {
    if (IS_NATIVE && !tourOn) void import('@/lib/nativeNotifications').then((n) => n.askNotificationsOnce());
  }, [tourOn]);

  const today = todayISO();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  // Pay days plus the weekend/holiday rule: what every period calculation takes.
  const schedule = payDaysOf(settings);
  const reminderIds = useReminderIds();
  // The month of today's PERIOD (periodMonthOf): paid on the 10th/25th,
  // October 1st–9th are still September's last period.
  const { y: todayYear, m: todayMonth } = periodMonthOf(today, schedule);

  // Visible month. Starts on the current one; the arrows move it.
  // Everything below (flow, pay periods, upcoming) is recalculated for
  // THIS month. null = follow "today" (settings load after the first render).
  const [ownCursor, setOwnCursor] = useState<{ y: number; m: number } | null>(null);
  const cursor = ownCursor ?? { y: todayYear, m: todayMonth };
  const setCursor = (next: { y: number; m: number } | ((c: { y: number; m: number }) => { y: number; m: number })) =>
    setOwnCursor((c) => (typeof next === 'function' ? next(c ?? { y: todayYear, m: todayMonth }) : next));
  const { y: year, m: month } = cursor;
  const isCurrentMonth = year === todayYear && month === todayMonth;
  // The month's NAME, which isn't always the key's: paid on the 30th, the
  // periods of September run 30 Sep → 29 Oct and are called "Octubre".
  const { y: shownYear, m: shownMonth } = displayMonth(cursor, schedule);

  // Recurring transactions are only materialized ~3 months ahead. Looking
  // at a month outside that window means they have to be created, or the
  // month comes out empty even though the rule has no end date.
  useEffect(() => { void ensureMonthMaterialized(year, month); }, [year, month]);

  const loadedTransactions = useAllTransactions();
  const transactions = loadedTransactions ?? EMPTY;
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const paymentMethods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // Desktop (§9g): two columns, with Movimientos embedded as a table on the
  // right. The header's search box feeds it; ⌘K focuses the box.
  const desktop = useBreakpoint() === 'desktop';
  const [query, setQuery] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const budgets = useLiveQuery(
    () => (desktop ? localRepository.listBudgets(shownYear, shownMonth) : Promise.resolve([])),
    [desktop, shownYear, shownMonth],
  ) ?? EMPTY;
  // Only the desktop shows budgets: on a phone `budgets` is empty and this is skipped (audit FE-9).
  const budgetSummary = useMemo(
    () => summarizeColumns(budgetColumns(categories, desktop ? budgets : EMPTY, desktop ? transactions.filter(countsInAnalytics) : EMPTY, schedule)),
    [categories, budgets, transactions, schedule, desktop],
  );
  const hasTransactions = transactions.length > 0;
  useEffect(() => {
    if (!desktop) return;
    const focus = () => { searchRef.current?.focus(); searchRef.current?.select(); };
    if (consumeSearchFocus()) focus();
    return onSearchFocusRequest(() => { consumeSearchFocus(); focus(); });
  }, [desktop]);

  const resolved = useMemo(
    () => withResolvedPeriods(transactions, schedule),
    [transactions, schedule],
  );
  // Shared expenses written by a repeating rule: bills, not "Hoy llevas" (1.21.0).
  const { snapshot: sharedSnapshot } = useSharedState();
  const repeatingShared = useMemo(
    () => new Set(sharedSnapshot.groups.flatMap((g) => g.expenses.filter((e) => e.recurringId).map((e) => e.id))),
    [sharedSnapshot],
  );

  // As many keys as the month has periods: two if you're paid biweekly,
  // one if you're paid once a month. Asking for Q1 and Q2 by hand left
  // out transactions — and crashed — as soon as the periods weren't two.
  const monthKeys = useMemo(
    () => periodsOfMonth(year, month, schedule),
    [year, month, schedule],
  );

  // By the CHARGE period, not the entry one: these four numbers — flow,
  // left to pay, upcoming — answer "how much money moves this month", and
  // a card purchase moves on the day the statement gets paid, not the day
  // you made it. See domain/periodo/resolve.ts.
  const monthTransactions = useMemo(
    () => resolved.filter((t) => monthKeys.includes(t.chargePeriodKey)),
    [resolved, monthKeys],
  );

  // With the pay days: without them it falls back to the default [10, 25]
  // and draws TWO periods even if you're paid once a month — the second
  // one, empty.
  const monthBalance = useMemo(
    () => calculateMonthBalance(resolved, year, month, schedule),
    [resolved, year, month, schedule],
  );
  const flow = useMemo(() => calculateMonthFlow(monthTransactions), [monthTransactions]);
  // Lista and Calendario: the month's three totals as Análisis counts them (FIN-3, Root's D1 a).
  const totals = useMemo(() => balanceTotals(monthTransactions), [monthTransactions]);

  // Disjoint sets: a card expense counts ONCE, under card. The three
  // filters used to overlap and the chip showed an inflated count next
  // to a correct total. See domain/totals/outstanding.ts.
  const toPay = useMemo(() => calculateOutstanding(monthTransactions), [monthTransactions]);

  // Card balances that are already overdue and still not marked paid.
  // Looks at the WHOLE history, not just the month: what got forgotten
  // in June is still eating into the limit today, and that is exactly
  // what nobody remembers on their own.
  const overdue = useMemo(
    () => unpaidBalances(paymentMethods, transactions, today),
    [paymentMethods, transactions, today],
  );

  // Upcoming: the SAME month list that feeds the hero, so "left to pay"
  // up top and "expect to spend" down below always agree.
  const upcoming = useMemo(() => selectUpcoming(monthTransactions, 8), [monthTransactions]);
  // How Inicio shows the movements (Ajustes › Inicio, 1.36.0).
  const homeView = settings.homeView ?? 'summary';
  const homeRows = useMemo(() => transactions.filter((tx) => !isEmptyCarry(tx)), [transactions]);

  // Active pay period: asked from the domain instead of recalculated
  // here. The by-hand version (`dia < quincenaStartDays[1] ? 0 : 1`) was
  // WRONG for the first ~9 days of every month: September 3rd marked the
  // September 10th period as active, when the one still running is
  // AUGUST 25th's — which is exactly the one that crosses the month
  // boundary, the case the domain already models and has tests for.
  const todayKey = useMemo(
    () => calculatePeriod(today, schedule).key,
    [today, schedule],
  );
  const activePeriodIdx = monthKeys.indexOf(todayKey);
  // The period the context line talks about: today's, or the month's first
  // one when you're looking at another month.
  const linePeriodIdx = activePeriodIdx >= 0 ? activePeriodIdx : 0;
  const linePeriod = monthBalance.periods[linePeriodIdx];
  // Its real days, and on the period running now, how many are left: on
  // October 4th, paid on the 10th/25th, "25 Sep – 9 Oct · faltan 5 días"
  // says plainly why the screen still shows September.
  const lineRange = monthKeys[linePeriodIdx] ? rangeFromKey(monthKeys[linePeriodIdx], schedule) : null;
  const lineColorVar = linePeriodIdx % 2 === 1 ? '--q25-text' : '--q10-text';

  // "septiembre" inside a Spanish sentence, "September" in English.
  // Capitalised in both languages, as the prototype writes it (§3).
  const monthInSentence = monthName(shownMonth);

  async function handleLoadDemo() {
    setLoadingDemo(true);
    try {
      await seedDemoTransactions();
    } finally {
      setLoadingDemo(false);
    }
  }

  async function toggleTxPaid(tx: Transaction) {
    const paid = tx.status !== 'paid';
    // A recurring saving moves money to Mis ahorros: asked first (DIALOGOS.md 2a).
    if (paid && tx.recurringRuleId && tx.categoryId === SAVINGS_CATEGORY_ID && !tx.savingsOut) {
      const ok = await confirmAction({
        tone: 'q10',
        title: t('cf.markPaidTitle'),
        body: fill(t('cf.markSavingBody'), { concept: tx.concept, amount: formatMoney(tx.amount) }),
        rows: [
          { label: t('cf.toSavings'), value: `+ ${formatMoney(tx.amount)}`, tone: 'pos' },
          { label: t('cf.availableBalance'), value: `− ${formatMoney(tx.amount)}`, tone: 'neg' },
        ],
        confirmLabel: t('cf.markPaid'),
      });
      if (!ok) return;
    }
    haptic('medium');
    await localRepository.saveTransaction({ ...tx, status: paid ? 'paid' : 'pending', updatedAt: nowISO() });
    // Reversible: a Deshacer instead of a confirmation (DIALOGOS.md §1).
    showToast(t(paid ? (tx.type === 'income' ? 'cf.receivedOne' : 'cf.paidOne') : 'cf.pendingOne'), () => {
      void localRepository.saveTransaction({ ...tx, updatedAt: nowISO() });
    });
  }

  // Mis ahorros: what was saved up to the end of the shown month and its
  // change in it, planned rows included, like "Falta pagar" does.
  const shownRange = monthKeys.length > 0
    ? { from: rangeFromKey(monthKeys[0]!, schedule).start, to: rangeFromKey(monthKeys[monthKeys.length - 1]!, schedule).end }
    : null;
  // Root, 2026-10-19: every month shows what was saved up to its end, this
  // one and the coming ones with what's planned in them. Before the first
  // movement there was nothing yet, not even "what you already had".
  // "Lo que ya tenías" counts from the day it was entered (older ones,
  // undated, from the first movement).
  const openingSince = settings.savingsOpeningSince
    ?? transactions.reduce<string | null>((min, tx) => (tx.status !== 'cancelled' && (!min || tx.date < min) ? tx.date : min), null);
  const opening = shownRange && openingSince && shownRange.to >= openingSince ? settings.savingsOpening ?? 0 : 0;
  // Before the first saving (or "lo que ya tenías") there's nothing to show.
  const noSavingsYet = shownRange !== null && opening === 0
    && !transactions.some((tx) => tx.date <= shownRange.to && savingsDelta(tx) !== 0);
  const saved = shownRange
    ? savingsPlannedTotal(transactions, opening, shownRange.to)
    : savingsTotal(transactions, settings.savingsOpening ?? 0, today);
  // The row shows what is really there TODAY in every month, the very number
  // the sheet opens with (audit 2026-11-10, FP-1/FP-2: a past month showed
  // its closing balance and the sheet today's). What the shown month saved,
  // or plans to, rides in the small line.
  const savedReal = shownRange ? pocketEntries.total : saved;
  const shownIsPast = shownRange !== null && shownRange.to < today;
  const savedMonth = shownRange ? savingsPlannedChange(transactions, shownRange.from, shownRange.to) : 0;
  // "planeado" when some of it hasn't happened yet.
  const savingsAhead = shownRange !== null && savedMonth !== savingsChange(transactions, shownRange.from, shownRange.to, today);
  // Saldo a favor: what reached the period the hero line talks about. A
  // deleted one shows $ 0; the card never goes away.
  const lineKey = monthKeys[linePeriodIdx];
  const carryTx = lineKey ? monthTransactions.find((tx) => carriedFrom(tx) !== null && tx.type === 'income' && tx.chargePeriodKey === lineKey && tx.status !== 'cancelled') : undefined;
  const carryAmount = carryTx?.amount ?? 0;
  const carryLine = carryTx?.notes
    ?? (lineRange ? carryNote(previousPeriodKey(lineRange.start, schedule), schedule) : '');

  const nav = (
    <MonthNav
      compact
      large={desktop}
      label={`${monthName(shownMonth).slice(0, 3)} ${shownYear}`}
      widthSample={widestMonthLabel(true)}
      todayIsAhead={year * 12 + month < todayYear * 12 + todayMonth}
      onPrev={() => setCursor((c) => shiftMonth(c.y, c.m, -1))}
      onNext={() => setCursor((c) => shiftMonth(c.y, c.m, 1))}
      onToday={isCurrentMonth ? undefined : () => setCursor({ y: todayYear, m: todayMonth })}
    />
  );

  // Inicio's own header (§3): the brand on the left and the month on the
  // right. It replaces the global brand bar; the other screens are
  // oriented by their large title.
  const header = (
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, height: 44 }}>
      {transactions.length > 0 ? (
        <MonthNav
          bare
          headline
          label={`${monthName(shownMonth)} ${shownYear}`}
          widthSample={widestMonthLabel()}
          todayIsAhead={year * 12 + month < todayYear * 12 + todayMonth}
          onPrev={() => setCursor((c) => shiftMonth(c.y, c.m, -1))}
          onNext={() => setCursor((c) => shiftMonth(c.y, c.m, 1))}
          onToday={isCurrentMonth ? undefined : () => setCursor({ y: todayYear, m: todayMonth })}
        />
      ) : (
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Logo size={22} />
          <span style={{ fontSize: 'var(--fs-17)', fontWeight: 700, letterSpacing: '-0.015em', whiteSpace: 'nowrap' }}>
            Step up<TradeMark />
          </span>
        </span>
      )}
      {/* Esencial: the buzón beside Compartidas, both as plain circles. */}
      <span style={{ display: 'flex', gap: 8, flex: 'none' }}><InboxButton /><SharedHeaderButton /></span>
    </header>
  );

  // The same empty state as the phone; on desktop it goes in the left column,
  // beside an (empty) Movimientos, so the header's actions stay reachable.
  const emptyHome = (
    <EmptyState
      title={t('home.noTransactions')}
      body={t('home.noTransactionsBody')}
      action={{ label: loadingDemo ? t('home.loading') : t('home.loadSample'), onClick: handleLoadDemo }}
    />
  );

  const tour = !desktop && (<>
    {tourOn && <GuidedTour payDays={schedule} onClose={closeTour} />}
    {firstOpen && <NewMovementSheet onClose={() => setFirstOpen(false)} />}
  </>);

  // Movements still loading: the real header, the rest as a skeleton.
  if (loadedTransactions === undefined && !desktop) {
    return <HomeFrame>{header}<HomeSkeletonBody /></HomeFrame>;
  }

  if (transactions.length === 0 && !desktop) {
    return (
      <HomeFrame>
        {header}
        <h1 style={{ margin: '0 0 16px', fontSize: 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.025em' }}>
          {settings.displayName ? `${t('home.hello')}, ${settings.displayName}` : t('home.title')}
        </h1>
        {/* An empty Inicio has no balance to point at: the tour shows one
            marked "Ejemplo", gone when it ends. */}
        {tourOn && (
          <section data-tour="saldo" style={{ textAlign: 'center', padding: '14px 4px 18px' }}>
            <ExampleTag />
            <p style={{ margin: '10px 0 0', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>
              {fill(t('home.heroLineNoName'), { month: monthInSentence })}
            </p>
            <div style={{ marginTop: 2, display: 'flex', justifyContent: 'center' }}>
              <BigAmount value={settings.currency === 'COP' ? 1_240_000 : 1_240} size={50} color="var(--text)" />
            </div>
          </section>
        )}
        <ArrivedStrip example={tourOn} />
        {/* Where "Ver todos" will be, for the tour's Movimientos step. */}
        {tourOn && (
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '6px 4px 8px' }}>
            <h2 style={{ fontSize: 'var(--fs-22)', fontWeight: 700, letterSpacing: '-0.015em', margin: 0 }}>{t('home.leftThisMonth')}</h2>
            <button type="button" data-tour="movimientos" onClick={() => navigate('/movimientos')} style={{ background: 'none', border: 'none', padding: '12px 0', minHeight: 44, color: 'var(--q10-text)', fontSize: 'var(--fs-15)', cursor: 'pointer' }}>
              {t('home.seeAllShort')}
            </button>
          </div>
        )}
        {emptyHome}
        {tour}
      </HomeFrame>
    );
  }

  // Only if there is something to warn about. Everything being up to date
  // is not news — same rule as SyncIndicator.
  const overdueBanner = overdue.length > 0 && (
    <button
      type="button"
      onClick={() => navigate('/tarjeta')}
      style={{
        width: '100%', textAlign: 'left', cursor: 'pointer',
        display: 'flex', alignItems: 'center', gap: 12,
        background: 'var(--danger-soft)',
        border: '1px solid color-mix(in srgb, var(--danger) 30%, var(--line))',
        borderRadius: 'var(--radius-m)', padding: '12px 14px', marginBottom: desktop ? 0 : 16,
        color: 'var(--text)',
      }}
    >
      <IconCreditCardOff size={22} stroke={1.75} aria-hidden style={{ flex: 'none' }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 700, fontSize: 'var(--text-base)', color: 'var(--danger-text)' }}>
          {overdue.length === 1 ? t('home.unpaidBalance') : `${overdue.length} ${t('home.unpaidBalances')}`}
        </span>
        <span style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
          {overdue.length === 1
            ? `${overdue[0]!.card.name} · ${t('home.overdueOn')} ${shortDay(overdue[0]!.paymentDate)}`
            : t('home.markThem')}
        </span>
      </span>
      <span className="figures" style={{ flex: 'none', fontWeight: 700, color: 'var(--danger-text)' }}>
        {formatMoney(overdue.reduce((a, v) => a + v.total, 0))}
      </span>
    </button>
  );

  // Design review 2026-11-10 (lot 4): two pills instead of three small lines.
  // The first one is the period; tapping it shows its dates.
  const periodLine = linePeriod && (
    <div style={{ marginTop: desktop ? 12 : 14, display: 'flex', justifyContent: desktop ? 'flex-start' : 'center' }}>
      <button
        type="button"
        data-testid="home-period"
        aria-expanded={datesOpen}
        onClick={() => setDatesOpen((v) => !v)}
        style={heroPill}
      >
        <span aria-hidden style={{ width: 7, height: 7, borderRadius: 4, flex: 'none', background: `var(${lineColorVar})` }} />
        <span style={{ color: `var(${lineColorVar})`, fontWeight: 600, whiteSpace: 'nowrap' }}>
          {periodLabel(schedule, linePeriodIdx, month)}
        </span>
        <span className="figures" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          · {fill(t('home.periodLeft'), { amount: formatMoney(linePeriod.remainder) })}
        </span>
        {lineRange && activePeriodIdx >= 0 && daysLeft(today, lineRange.end) > 0 && (
          <span className="figures" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
            · {fill(t(daysLeft(today, lineRange.end) === 1 ? 'home.pillDay' : 'home.pillDays'), { n: daysLeft(today, lineRange.end) })}
          </span>
        )}
      </button>
    </div>
  );
  const periodDays = lineRange && datesOpen && (
    <p
      data-testid="period-days"
      style={{ margin: '6px 0 0', textAlign: desktop ? 'left' : 'center', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}
    >
      {activePeriodIdx >= 0 && <b style={{ fontWeight: 600 }}>{t('period.now')}: </b>}
      {shortRange(lineRange.start, lineRange.end)}
      {activePeriodIdx >= 0 && ` · ${daysLeftText(t, daysLeft(today, lineRange.end))}`}
    </p>
  );

  // The period running now, only when looking at today's month: what can go
  // on today, and the pay that just arrived (novedades-producto, 1.4.0).
  const running = isCurrentMonth && activePeriodIdx >= 0 && linePeriod && lineRange ? linePeriod : null;
  const allowance = running && lineRange ? dailyAllowance(resolved, running.key, running.remainder, today, lineRange.end, repeatingShared) : null;
  // What "Hoy llevas" adds up, to show on tap (1.21.0).
  const todayItems = allowance ? resolved.filter((tx) => everyday(tx, today, repeatingShared)) : [];
  // What "Repartir" wrote syncs, so any device sees a pay already split (audit F-6).
  const splitDates = running
    ? resolved.filter((tx) => tx.chargePeriodKey === running.key && tx.categoryId === SAVINGS_CATEGORY_ID && tx.status !== 'cancelled'
      && (tx.concept === SYSTEM_CONCEPTS.pay.es || tx.concept === SYSTEM_CONCEPTS.pay.en)).map((tx) => tx.date)
    : [];
  const pay = running ? payToSplit(resolved, running.key, running.income, today, handledPays, splitDates) : null;
  const periodWord = t(monthKeys.length > 1 ? 'today.periodFortnight' : 'today.periodMonth');
  // Cierre de quincena: on the last day and the first days after, on today's month.
  const closeKey = isCurrentMonth ? closingKey(today, schedule) : null;
  const closing = closeKey && !closingDone.has(closeKey) && !movedAtClose(resolved, closeKey)
    ? periodClosing(resolved, closeKey, today, schedule) : null;

  // The four numbers that make it up, in one card. None can be negative.
  // "Falta pagar" opens its breakdown.
  const flowGrid = (
    <div
      style={{
        display: 'grid', gridTemplateColumns: desktop ? '1fr 1fr' : '1fr', gap: desktop ? 1 : 0,
        borderRadius: desktop ? 14 : 'var(--radius-card)', overflow: 'hidden',
        background: desktop ? 'var(--line)' : 'var(--surface)', border: 'none',
        marginTop: desktop ? 20 : 0,
      }}
    >
      <FlowCell label={t('home.alreadyReceived')} value={flow.received} tone="positive" inset={desktop} row={!desktop} />
      <FlowCell label={t('home.leftToReceive')} value={flow.toReceive} tone="positive" inset={desktop} row={!desktop} />
      <FlowCell label={t('home.alreadyPaid')} value={flow.paid} tone="plain" inset={desktop} row={!desktop} />
      <FlowCell
        label={t('home.leftToPay')}
        value={flow.toPay}
        tone="danger"
        inset={desktop}
        row={!desktop}
        onClick={toPay.count > 0 ? () => setPorPagarOpen(true) : undefined}
      />
    </div>
  );

  // Upcoming transactions FOR THE visible month: income and expenses.
  const upcomingList = upcoming.length === 0 ? (
    <p style={{ color: 'var(--text-faint)', fontSize: 'var(--text-sm)' }}>
      {t('home.nothingPending')} — {monthName(shownMonth)}.
    </p>
  ) : (
    <div style={desktop ? {} : { background: 'var(--surface)', borderRadius: 'var(--radius-card)', overflow: 'hidden' }}>
      {upcoming.map((tx, idx) => {
        const cat = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
        const isIncome = tx.type === 'income';
        const isPaid = tx.status === 'paid';
        const isLate = isCurrentMonth && relevantDate(tx) < today;
        return (
          <div
            key={tx.id}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: desktop ? '10px 0' : '12px 14px',
              borderBottom: idx < upcoming.length - 1 ? (desktop ? '1px solid var(--line)' : '0.5px solid var(--line)') : 'none',
            }}
          >
            <button
              type="button"
              onClick={() => toggleTxPaid(tx)}
              // An action label ("Marcar X como pagado"), so no aria-pressed (audit FE-8).
              className="hit"
              aria-label={fill(t('transactions.markAs'), {
                c: tx.concept,
                state: isPaid
                  ? t(isIncome ? 'transactions.stateNotReceived' : 'transactions.statePending')
                  : t(isIncome ? 'transactions.stateReceived' : 'transactions.statePaid'),
              })}
              style={{
                width: desktop ? 24 : 26, height: desktop ? 24 : 26, minWidth: desktop ? 24 : 26, borderRadius: 14, flex: 'none',
                border: `1.5px solid ${isPaid ? 'var(--positive)' : 'var(--line-strong)'}`,
                background: isPaid ? 'var(--positive)' : 'transparent',
                color: isPaid ? 'var(--on-accent)' : 'transparent',
                display: 'grid', placeItems: 'center', cursor: 'pointer', fontSize: 'var(--fs-15)',
                transition: 'all var(--dur-fast) var(--ease-spring-out)',
              }}
            >
              <IconCheck size={desktop ? 13 : 14} stroke={3} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => navigate('/movimientos')}
              style={{
                flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none',
                padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, color: 'var(--text)',
              }}
            >
              <CategoryAvatar
                icon={cat?.icon ?? (isIncome ? 'salary' : 'other')}
                color={cat ? categoryColor(cat) : UNCATEGORIZED_COLOR}
                size={desktop ? 36 : 38}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-md)', fontWeight: 500, minWidth: 0 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept}</span>
                  {tx.source && <ArrivedAloneMark />}
                  {reminderIds.has(tx.id) && <ReminderMark />}
                </div>
                <div style={{ fontSize: 'var(--text-xs)', color: isLate ? 'var(--danger-text)' : 'var(--text-muted)' }}>
                  {isLate ? `${t('home.overdue')} ` : ''}{shortDay(relevantDate(tx))}
                  {tx.categoryId === SAVINGS_CATEGORY_ID && !tx.savingsOut && ` · ${t('home.addsToSavings')}`}
                </div>
              </div>
            </button>
            <span
              className="figures"
              style={{
                fontWeight: 700, fontSize: 'var(--fs-17)',
                color: isPaid ? 'var(--text-faint)' : isIncome ? 'var(--positive-text)' : 'var(--text)',
                textDecoration: isPaid ? 'line-through' : 'none',
              }}
            >
              {isIncome ? '+ ' : ''}{formatMoney(tx.amount)}
            </span>
          </div>
        );
      })}
    </div>
  );

  if (desktop) {
    const name = settings.displayName.trim();
    const dateLine = new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-CO', {
      weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
    }).formatToParts(new Date(`${today}T12:00:00Z`))
      // Weekday and month start uppercase ("Martes, 4 de Noviembre"), Root's rule.
      .map((p) => (p.type === 'weekday' || p.type === 'month' ? p.value.charAt(0).toUpperCase() + p.value.slice(1) : p.value))
      .join('');
    const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
    const card: React.CSSProperties = {
      background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 20,
    };
    return (
      <div className="screen screen-wide">
        <header style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <div style={{ fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>
              {dateLine.charAt(0).toUpperCase() + dateLine.slice(1)}
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2 }}>
              {name ? `${t('home.hello')}, ${name}` : t('home.title')}
            </h1>
          </div>
          {nav}
          <label
            style={{
              display: 'flex', alignItems: 'center', gap: 8, width: 300, height: 40, padding: '0 10px 0 14px',
              borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--text-faint)',
            }}
          >
            <IconSearch size={17} stroke={1.9} aria-hidden style={{ flex: 'none' }} />
            <input
              ref={searchRef}
              id={SEARCH_INPUT_ID}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.preventDefault(); setQuery(''); } }}
              placeholder={t('desk.search')}
              aria-label={t('desk.search')}
              aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
              style={{
                flex: 1, minWidth: 0, height: '100%', border: 'none', outline: 'none', background: 'none',
                color: 'var(--text)', fontSize: 'var(--fs-15)',
              }}
            />
            <kbd
              aria-hidden
              style={{
                flex: 'none', fontFamily: 'inherit', fontSize: 'var(--fs-12)', border: '1px solid var(--line-strong)',
                borderRadius: 5, padding: '1px 6px', color: 'var(--text-faint)',
              }}
            >
              {isMac ? '⌘K' : 'Ctrl K'}
            </kbd>
          </label>
          <InboxButton desktop />
          <button
            type="button"
            onClick={() => { haptic('light'); setQuickOpen(true); }}
            style={{
              // A fixed width: "New transaction" and "Nuevo movimiento" differ,
              // and the month arrows beside it must not move with the language.
              width: 196, justifyContent: 'center',
              height: 40, padding: '0 16px', borderRadius: 14, border: 'none', cursor: 'pointer',
              background: 'var(--action)', color: 'var(--on-action)', fontWeight: 700, fontSize: 'var(--fs-15)',
              display: 'flex', alignItems: 'center', gap: 6,
            }}
          >
            <IconPlus size={17} stroke={2.4} aria-hidden />
            {t('desk.newTransaction')}
          </button>
        </header>

        <div
          data-testid="home-columns"
          style={{ display: 'grid', gridTemplateColumns: '410px minmax(0, 1fr)', gap: 24, marginTop: 26, alignItems: 'start' }}
        >
          {!hasTransactions ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
              <InboxCard />
              {emptyHome}
            </div>
          ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
            {overdueBanner}
            <section style={{ ...card, padding: 24 }}>
              <h2 style={{ margin: 0, fontSize: 'var(--fs-15)', fontWeight: 400, color: 'var(--text-muted)' }}>
                {fill(t('home.heroLineNoName'), { month: monthInSentence })}
              </h2>
              <div style={{ marginTop: 8 }}>
                <BigAmount
                  value={monthBalance.leftover}
                  size={52}
                  color={monthBalance.leftover >= 0 ? 'var(--text)' : 'var(--danger-text)'}
                />
              </div>
              {periodLine}
              {periodDays}
              {flowGrid}
            </section>

            <InboxCard />

            <section style={{ ...card, padding: '18px 18px 8px' }}>
              <h2 style={{ margin: '0 0 6px', fontSize: 'var(--fs-17)', fontWeight: 700 }}>{t('home.leftThisMonth')}</h2>
              {upcomingList}
            </section>

            <section style={{ ...card, padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--fs-17)', fontWeight: 700 }}>{t('budgets.title')}</h2>
                <button
                  type="button"
                  onClick={() => navigate('/ajustes/presupuestos')}
                  aria-label={t('budgets.editAll')}
                  style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-13)' }}
                >
                  {t('budgets.edit')}
                </button>
              </div>
              {budgetSummary.spending || budgetSummary.savings ? (
                <div style={{ marginTop: 12 }}><BudgetStats summary={budgetSummary} /></div>
              ) : null}
              <BudgetColumns
                categories={categories}
                budgets={budgets}
                transactions={transactions}
                payDays={schedule}
                width={76}
                bleed={18}
              />
            </section>
          </div>
          )}

          <TransactionsScreen embedded={{ year, month, query, onQueryChange: setQuery }} />
        </div>

        {porPagarOpen && (
          <ToPaySheet toPay={toPay} onClose={() => setPorPagarOpen(false)} />
        )}
        <QuickActions open={quickOpen} onClose={() => setQuickOpen(false)} />
      </div>
    );
  }

  return (
    <HomeFrame>
      {header}

      {overdueBanner}

      {/* Rediseño minimalista: on the period running now, "Puedes gastar hoy"
          is the hero (HomeHero, by look) and "Te queda en …" moves into a card
          under it. On another month there's no "today": Te queda stays the hero. */}
      {allowance && running && lineRange && (
        <HomeHero
          look={look}
          allowance={allowance}
          period={periodWord}
          periodName={periodLabel(schedule, linePeriodIdx, month)}
          noIncome={running.income === 0}
          bars={dailySpending(resolved, lineRange.start, lineRange.end, repeatingShared)}
          items={todayItems}
          today={today}
          daysLeft={daysLeft(today, lineRange.end)}
        />
      )}

      <section data-tour="saldo" style={allowance ? { textAlign: 'center', padding: '14px 12px 14px', background: 'var(--surface)', borderRadius: 'var(--radius-card)', marginBottom: 12 } : { textAlign: 'center', padding: '14px 4px 18px' }}>
        <h1 style={{ margin: 0, fontSize: 'var(--fs-15)', fontWeight: 400, color: 'var(--text-muted)' }}>
          {settings.displayName.trim()
            ? fill(t('home.heroLine'), { name: settings.displayName.trim(), month: monthInSentence })
            : fill(t('home.heroLineNoName'), { month: monthInSentence })}
        </h1>
        <div style={{ marginTop: 2, display: 'flex', justifyContent: 'center' }}>
          <BigAmount
            value={monthBalance.leftover}
            size={allowance ? 34 : 50}
            color={monthBalance.leftover >= 0 ? 'var(--text)' : 'var(--danger-text)'}
          />
        </div>
        {periodLine}
        {periodDays}
        <div style={{ marginTop: 6, display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            data-testid="home-carry"
            aria-expanded={carryLine ? carryOpen : undefined}
            onClick={() => setCarryOpen((v) => !v)}
            style={heroPill}
          >
            <span className="figures" style={{ fontWeight: 600, color: carryAmount > 0 ? 'var(--positive-text)' : 'var(--text-faint)' }}>
              {carryAmount > 0 ? '+ ' : ''}{formatMoney(carryAmount)}
            </span>
            <span style={{ color: 'var(--text-muted)' }}>{t('home.carryInline')}</span>
            {carryLine && <span aria-hidden style={{ color: 'var(--text-dim)' }}>›</span>}
          </button>
        </div>
        {carryOpen && carryLine && (
          <p data-testid="home-carry-from" style={{ margin: '6px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{carryLine}</p>
        )}
      </section>

      {/* Primeros pasos (P-2): goes away once the three are done. */}
      {!tourOn && isCurrentMonth && <FirstSteps />}

      {/* The "Ahora" slot: whatever is happening right now, one row each. */}
      <ArrivedStrip example={tourOn} />

      {!tourOn && <WhatsNew />}

      {pay && <PayStrip pay={pay} onOpen={() => setPayOpen(true)} />}

      {closing && <ClosingStrip closing={closing} name={periodNameOf(closing.key, schedule)} onOpen={() => setClosingOpen(true)} />}

      <CurrentTripCard />

      {/* Lista and Calendario (1.36.0): the three totals in one row, so the
          movements sit right under "Puedes gastar hoy". The same figures as
          Análisis › Balance (audit 2026-12-05, FIN-3). */}
      {homeView !== 'summary' && (
        <div data-testid="home-totals" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', background: 'var(--surface)', borderRadius: 'var(--radius-card)', overflow: 'hidden' }}>
          {([
            { label: t('home.inRow'), value: totals.income, color: 'var(--positive-text)' },
            { label: t('home.outRow'), value: totals.expense, color: 'var(--danger-text)', onClick: toPay.count > 0 ? () => setPorPagarOpen(true) : undefined },
            { label: t('home.savingsShort'), value: totals.saved, color: 'var(--q10-text)', onClick: () => setSavingOpen(true) },
          ] as Array<{ label: string; value: number; color: string; onClick?: () => void }>).map((c, i) => {
            const style = {
              padding: '11px 4px', minHeight: 56, border: 'none', borderLeft: i ? '0.5px solid var(--line)' : 'none', minWidth: 0,
              background: 'none', color: 'var(--text)', font: 'inherit', cursor: c.onClick ? 'pointer' : 'default', textAlign: 'center',
            } as const;
            const body = (<>
              <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{c.label}</span>
              {/* One line even with Texto grande on 360 px (FE-8). */}
              <span className="figures" style={{ display: 'block', whiteSpace: 'nowrap', fontSize: 'min(var(--fs-15), 4vw)', fontWeight: 700, color: c.value === 0 ? 'var(--text-faint)' : c.color }}>
                {formatMoney(c.value)}
              </span>
            </>);
            // A figure you can't tap is a figure, not a dimmed button (FE-8).
            return c.onClick
              ? <button key={c.label} type="button" onClick={c.onClick} style={style}>{body}</button>
              : <div key={c.label} style={style}>{body}</div>;
          })}
        </div>
      )}

      {/* Ingresos, Egresos and Mis ahorros: one iOS grouped list. What's still to
          come rides under each as its second line. */}
      {homeView === 'summary' && (
      <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius-card)', overflow: 'hidden', marginBottom: 8 }}>
        <SummaryRow
          icon={<IconArrowDown size={17} stroke={2.4} aria-hidden />}
          tint="var(--positive)"
          title={t('home.inRow')}
          subLabel={t('home.leftToReceive')}
          sub={flow.toReceive}
          value={flow.received}
          valueColor={flow.received === 0 ? 'var(--text-faint)' : 'var(--text-muted)'}
        />
        <SummaryRow
          icon={<IconArrowUp size={17} stroke={2.4} aria-hidden />}
          tint="var(--danger)"
          title={t('home.outRow')}
          subLabel={t('home.leftToPay')}
          sub={flow.toPay}
          value={flow.paid}
          valueColor={flow.paid === 0 ? 'var(--text-faint)' : 'var(--text-muted)'}
          onClick={toPay.count > 0 ? () => setPorPagarOpen(true) : undefined}
        />
        <button
          type="button"
          data-testid="home-savings"
          onClick={() => setSavingOpen(true)}
          className="row-hover"
          style={{
            width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', cursor: 'pointer',
            padding: '9px 16px', minHeight: 56, border: 'none', background: 'var(--surface)', color: 'var(--text)', font: 'inherit',
          }}
        >
          <IconTile tint="var(--q10)">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={PIGGY_ICON} /></svg>
          </IconTile>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-17)' }}>{t('home.mySavings')}</span>
            {noSavingsYet ? (
              <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                {t('home.noSavingsYet')}
              </span>
            ) : (
              <>
                <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
                  {fill(t(savingsAhead ? 'home.savedPlannedTo' : shownIsPast ? 'home.savedInMonth' : 'home.savedThisMonth'), {
                    amount: formatSigned(savedMonth, savedMonth >= 0 ? 1 : -1),
                    month: monthName(shownMonth).slice(0, 3),
                    total: formatMoney(saved),
                    date: shownRange ? shortDay(shownRange.to) : '',
                  })}
                </span>
                {/* One colour per pocket (BOLSILLOS.md §2), today's split. */}
                {pocketEntries.pockets.length > 0 && <span style={{ display: 'block', marginTop: 6, maxWidth: 160 }}><PocketBar entries={pocketEntries.entries} height={3} /></span>}
              </>
            )}
          </span>
          {!noSavingsYet && (
            <span className="figures" style={{ fontSize: 'var(--fs-17)', flex: 'none', color: 'var(--text-muted)' }}>{formatMoney(savedReal)}</span>
          )}
          <span aria-hidden style={{ color: 'var(--text-dim)', fontSize: 'var(--fs-22)', flex: 'none' }}>›</span>
        </button>
      </div>
      )}

      {homeView !== 'summary' ? (
        <HomeMovements
          view={homeView}
          year={year}
          month={month}
          schedule={schedule}
          transactions={homeRows}
          categories={categories}
          paymentMethods={paymentMethods}
          settings={settings}
          today={today}
        />
      ) : (<>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '22px 4px 8px' }}>
        <h2 style={{ fontSize: 'var(--fs-22)', fontWeight: 700, letterSpacing: '-0.015em', margin: 0 }}>
          {t('home.leftThisMonth')}
        </h2>
        <button
          type="button"
          data-tour="movimientos"
          onClick={() => navigate('/movimientos')}
          style={{ background: 'none', border: 'none', padding: '12px 0', minHeight: 44, color: 'var(--q10-text)', fontSize: 'var(--fs-15)', cursor: 'pointer' }}
        >
          {t('home.seeAllShort')}
        </button>
      </div>

      {upcomingList}
      </>)}

      <Suspense fallback={null}>
      {closing && closingOpen && (
        <ClosingSheet
          closing={closing}
          name={periodNameOf(closing.key, schedule)}
          payDays={schedule}
          categories={categories}
          onClose={() => setClosingOpen(false)}
        />
      )}

      {pay && payOpen && running && allowance && (
        <PaySplitSheet
          pay={pay}
          period={periodLabel(schedule, linePeriodIdx, month)}
          periodWord={periodWord}
          periodColor={lineColorVar}
          owned={calculateOutstanding(resolved.filter((tx) => tx.chargePeriodKey === running.key))}
          remainder={allowance.free}
          days={allowance.days}
          currency={settings.currency}
          onClose={() => setPayOpen(false)}
        />
      )}
      </Suspense>
      {porPagarOpen && (
        <ToPaySheet toPay={toPay} onClose={() => setPorPagarOpen(false)} />
      )}
      {savingOpen && (
        <PocketsSheet
          onClose={() => setSavingOpen(false)}
          planned={savingsAhead && shownRange ? { amount: saved, until: shownRange.to } : undefined}
        />
      )}
      {tour}
    </HomeFrame>
  );
}

/** The pills under Inicio's big number: the period and the saldo a favor. */
const heroPill: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', columnGap: 5, maxWidth: '100%', minHeight: 32, padding: '6px 14px',
  border: 'none', borderRadius: 999, background: 'var(--surface)', color: 'var(--text)', font: 'inherit', fontSize: 'var(--fs-13)', cursor: 'pointer',
};

/** Same width and gutter as Screen, without its title row: Inicio has its own header. */
function HomeFrame({ children }: { children: React.ReactNode }) {
  return <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 var(--gap-l)' }}>{children}</div>;
}

function FlowCell({ label, value, tone, onClick, inset = false, row = false }: {
  label: string; value: number; tone: 'positive' | 'plain' | 'danger'; onClick?: () => void;
  /** Phone (Esencial): one row of an iOS grouped list, label left and amount right. */
  row?: boolean;
  /** Desktop (§9g 2a): the cells sit inside the hero card, on --hover. */
  inset?: boolean;
}) {
  // A zero is not news: it goes grey whatever the cell (prototype 1a).
  const color = value === 0 ? 'var(--text-faint)'
    : tone === 'positive' ? 'var(--positive-text)'
    : tone === 'danger' ? 'var(--danger-text)'
    : 'var(--text)';
  const body = row ? (
    <>
      <span style={{ flex: 1, fontSize: 'var(--fs-17)', color: 'var(--text)' }}>{label}</span>
      <span className="figures" style={{ fontSize: 'var(--fs-17)', fontWeight: 600, color, letterSpacing: 'normal' }}>
        {formatMoney(value)}
      </span>
    </>
  ) : (
    <>
      <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{label}</span>
      <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-17)', fontWeight: 700, color, marginTop: inset ? 0 : 2, letterSpacing: 'normal' }}>
        {formatMoney(value)}
      </span>
    </>
  );
  const cell: React.CSSProperties = row
    ? { background: 'var(--surface)', padding: '0 16px', minHeight: 48, display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', boxShadow: 'inset 0 -0.5px 0 var(--line)' }
    : { background: inset ? 'var(--hover)' : 'var(--surface)', padding: inset ? '12px 14px' : '14px 16px', textAlign: 'left' };
  if (!onClick) return <div style={cell}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      className="row-hover"
      style={{ ...cell, width: '100%', border: 'none', cursor: 'pointer', color: 'inherit', font: 'inherit', display: 'flex', alignItems: 'center', gap: row ? 10 : 6 }}
    >
      {row ? body : <span style={{ flex: 1, minWidth: 0 }}>{body}</span>}
      <span aria-hidden style={{ color: row ? 'var(--text-dim)' : 'var(--text-faint)', fontSize: 'var(--fs-22)', flex: 'none' }}>›</span>
    </button>
  );
}

/**
 * One row of Inicio's summary list (Esencial): a coloured square, the title,
 * "Falta …" with its amount as the second line, and the amount on the right.
 * The second line keeps the label and the amount as siblings.
 */
function SummaryRow({ icon, tint, title, subLabel, sub, value, valueColor, onClick }: {
  icon: React.ReactNode; tint: string; title: string; subLabel: string; sub: number; value: number;
  valueColor: string; onClick?: () => void;
}) {
  const body = (
    <>
      <IconTile tint={tint}>
        {icon}
      </IconTile>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 'var(--fs-17)' }}>{title}</span>
        <span style={{ display: 'flex', gap: 4, fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
          <span>{subLabel}</span>
          <span className="figures">{formatMoney(sub)}</span>
        </span>
      </span>
      <span className="figures" style={{ fontSize: 'var(--fs-17)', flex: 'none', color: valueColor }}>{formatMoney(value)}</span>
      {onClick && <span aria-hidden style={{ color: 'var(--text-dim)', fontSize: 'var(--fs-22)', flex: 'none' }}>›</span>}
    </>
  );
  const style: React.CSSProperties = {
    width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '9px 16px', minHeight: 56,
    background: 'var(--surface)', color: 'var(--text)', boxShadow: 'inset 0 -0.5px 0 var(--line)',
  };
  if (!onClick) return <div style={style}>{body}</div>;
  return (
    <button type="button" onClick={onClick} className="row-hover" style={{ ...style, border: 'none', cursor: 'pointer', font: 'inherit' }}>
      {body}
    </button>
  );
}

/** Tabler's piggy bank, as the prototype draws Mis ahorros. */
const PIGGY_ICON = 'M15 11v.01 M16 4v3.803a6.019 6.019 0 0 1 2.658 3.197h1.341a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-1.342c-.336 .95 -.907 1.8 -1.658 2.473v2.027a1.5 1.5 0 0 1 -3 0v-.583a6.04 6.04 0 0 1 -1 .083h-4a6.04 6.04 0 0 1 -1 -.083v.583a1.5 1.5 0 0 1 -3 0v-2.027a6 6 0 0 1 4 -10.473h2.5l4.5 -3z';

/**
 * "Tienes 3 movimientos por confirmar · Ejemplo": only in the tour, for the
 * buzón step when there's no buzón button (no cloud). Real entries show
 * only as the buzón's red count (Root, 2026-11-04).
 */
function ArrivedStrip({ example = false }: { example?: boolean }) {
  const t = useT();
  if (!example) return null;
  return (
    <NowRow
      testId="arrived-strip"
      tour="por-confirmar"
      icon={<IconMailbox size={17} stroke={2.2} aria-hidden />}
      tint="var(--q25)"
      text={fill(t('home.arrivedMany'), { n: 3 })}
      extra={<ExampleTag />}
      action={t('home.arrivedCta')}
      onClick={() => {}}
    />
  );
}

/** The "Ejemplo" mark on what the tour shows when Inicio has nothing yet. */
function ExampleTag() {
  const t = useT();
  return (
    <span style={{ fontSize: 'var(--fs-12)', fontWeight: 700, padding: '2px 8px', borderRadius: 10, color: 'var(--q10-text)', background: 'color-mix(in srgb, var(--q10) 14%, transparent)' }}>
      {t('home.example')}
    </span>
  );
}
