import { payDaysOf } from '@/domain/period/period';
import { useLanguage } from '@/i18n/language';
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { runSafe } from '@/lib/runSafe';
import { useConfirm } from '@/components/ui/ConfirmSheet';
import { showToast } from '@/components/ui/Toast';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { isSharedMonth } from '@/domain/shared/effect';
import { useLiveQuery } from 'dexie-react-hooks';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/EmptyState';
import { MonthNav, monthName, widestMonthLabel } from '@/components/ui/MonthNav';
import { Segmented } from '@/components/ui/Segmented';
import { IconCalendar, IconCheck, IconChevronDown, IconListCheck, IconPlane, IconSearch, IconTrash } from '@tabler/icons-react';
import { relativeDayLabel } from '@/components/ui/MiniCalendar';
import { useTrips } from '@/data/local/trips';
import { tripOn } from '@/features/trips/funding';
import { TripCard } from '@/features/trips/TripCard';
import { fill } from '@/lib/dateLabels';
import { CalendarView } from '@/features/calendar/CalendarView';
import { MovementsSkeletonBody, rememberMovementsShape } from '@/components/ui/Skeleton';
import { db } from '@/data/db';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { deleteInstallmentPlan, createInstallmentPlan } from '@/data/local/installmentPlans';
import { seedDemoTransactions } from '@/data/local/demoData';
import { ensureMonthMaterialized } from '@/data/local/materialize';
import { maybeScheduleReminder } from '@/features/notifications/scheduleReminder';
import { useReminderIds } from '@/features/notifications/useReminderIds';
import { formatMoney, formatSigned } from '@/domain/money/format';
import { calculatePeriod, periodMonthOf, periodsOfMonth } from '@/domain/period/period';
import { daysLeft, displayMonth } from '@/domain/period/display';
import { daysLeftText } from '@/lib/daysLeftText';
import { withResolvedPeriods } from '@/domain/period/resolve';
import { shiftMonth } from '@/domain/dates';
import { todayISO } from '@/lib/todayISO';
import { interpretText } from '@/domain/nlp/interpret';
import { isEmptyCarry, type Transaction } from '@/domain/types';
import { groupByDay, groupByPeriod, splitsAcrossPeriods, type ListTx } from './groupByPeriod';
import { closesStatement } from '@/domain/credit-card/closesStatement';
import { cardPaymentRow } from '@/domain/credit-card/cardPayment';
import { PayFromSheet } from '@/features/credit-card/PayFromSheet';
import { nowISO } from '@/lib/todayISO';
import { shortDay } from '@/lib/formatShortDate';
import { applyFilters, type StatusFilter, type TypeFilter } from './filters';
import { canDeleteHere, useActiveSharedGroups } from './sharedDeletable';
import { TABLE_COLUMNS, TransactionRow, TransactionTableRow } from './TransactionRow';
import { useInboxContext } from '@/features/inbox/InboxProvider';
import { TransactionForm, type Prefill } from './TransactionForm';
import { EMPTY } from '@/lib/empty';
import { useAllTransactions } from '@/data/local/allTransactions';


/**
 * Movimientos on desktop lives inside Inicio (§9g): Inicio owns the month
 * (its header's MonthNav) and the search (its header's box, ⌘K), and this
 * renders as a card with the table.
 */
export interface EmbeddedMovimientos {
  year: number;
  month: number;
  query: string;
  onQueryChange: (query: string) => void;
}

export function TransactionsScreen({ embedded }: { embedded?: EmbeddedMovimientos } = {}) {
  const { t } = useLanguage();
  // Índigo §0: months always start with a capital, mid-sentence too.
  const monthInSentence = (m: number) => monthName(m);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [prefill, setPrefill] = useState<Prefill | undefined>();
  const [ownQuery, setOwnQuery] = useState('');
  const query = embedded ? embedded.query : ownQuery;
  const setQuery = embedded ? embedded.onQueryChange : setOwnQuery;
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('todos');
  // Root (2026-10-19): the phone's Lista opens on what's still to pay;
  // Todos or Pagados are one tap away. Desktop keeps showing everything.
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(embedded ? 'todos' : 'pendientes');
  // Just recorded from the inbox: first in its group, tinted for a few seconds (BANDEJA-WEB.md).
  const { fresh } = useInboxContext();
  // "Tarjeta" (prototype 1a): only what went on a credit card.
  const [cardOnly, setCardOnly] = useState(false);
  // "Del buzón" (Esencial): only what arrived on its own and was accepted.
  const [inboxOnly, setInboxOnly] = useState(false);
  // null = we're not selecting. An empty Set = selection mode, with nothing
  // chosen yet. modify
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const confirm = useConfirm();
  const [applying, setApplying] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const today = todayISO();
  // A trip running today: Viajes reads "En viaje" and its card sits over the list.
  const tripNow = tripOn(useTrips(), today);
  const tripRows = useLiveQuery(() => (tripNow ? db.transactions.where('tripId').equals(tripNow.id).toArray() : []), [tripNow?.id]) ?? EMPTY;
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  // Pay days plus the weekend/holiday rule: what every period calculation takes.
  const schedule = payDaysOf(settings);
  const reminderIds = useReminderIds();
  // The month of today's PERIOD, not the calendar's (periodMonthOf): on the
  // 1st–9th, paid on the 10th/25th, today still sits in last month's view.
  const { y: todayYear, m: todayMonth } = periodMonthOf(today, schedule);
  // null = follow "today" (settings load after the first render).
  const [ownCursor, setOwnCursor] = useState<{ y: number; m: number } | null>(null);
  const setCursor = (next: { y: number; m: number } | ((c: { y: number; m: number }) => { y: number; m: number })) =>
    setOwnCursor((c) => (typeof next === 'function' ? next(c ?? { y: todayYear, m: todayMonth }) : next));
  const cursor = useMemo(
    () => (embedded ? { y: embedded.year, m: embedded.month } : ownCursor ?? { y: todayYear, m: todayMonth }),
    [embedded, ownCursor, todayYear, todayMonth],
  );
  const isCurrentMonth = cursor.y === todayYear && cursor.m === todayMonth;
  // What the month is CALLED (see domain/period/display.ts): paid on the
  // 30th, the periods of September are "Octubre".
  const shown = displayMonth(cursor, schedule);

  // See DashboardScreen: the month being viewed needs its recurring
  // instances created, even if it's two years out.
  useEffect(() => { void ensureMonthMaterialized(cursor.y, cursor.m); }, [cursor]);

  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const paymentMethods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  // Kept raw too: undefined (still loading) draws the skeleton, [] the empty state.
  const allTransactions = useAllTransactions();
  const loadedTransactions = useMemo(() => allTransactions?.filter((t) => !isEmptyCarry(t)), [allTransactions]);
  const transactions = loadedTransactions ?? EMPTY;
  // What the app has learned: the Shortcut deep link has to use it too.
  //
  // WITHOUT `?? VACIO` on purpose, unlike the ones above. useLiveQuery
  // returns undefined while loading and [] once it loaded and there's
  // nothing; collapsing both into [] makes it impossible to tell "I don't
  // know yet what I've learned" apart from "I haven't learned anything".
  // The effect below needs that distinction: if it runs too early with
  // [], it proposes the category from the keyword table and exactly what
  // was learned gets lost.
  const conceptIndex = useLiveQuery(() => db.conceptIndex.toArray(), []);

  // Open the form from a URL. Two forms, both for iOS Shortcuts:
  //
  //   field by field:
  //     /movimientos?nuevo=1&tipo=ingreso&monto=3000000&concepto=Sueldo
  //   in Spanish, which the app interprets:
  //     /movimientos?texto=gasté 45 mil en el almuerzo
  //     /movimientos?texto=<the whole bank SMS>
  //
  // The second exists because building the URL field by field forces the
  // Shortcut to pull the amount out with a regular expression, and the
  // SMS format is the bank's call. Sending the raw text, the app is the
  // one that interprets it — and it already knows what category you
  // assigned last time.
  useEffect(() => {
    const text = params.get('texto') ?? params.get('sms');
    if (params.get('nuevo') !== '1' && !text) return;

    // Wait for Dexie to return the payment methods before consuming the
    // URL. The effect runs on the first render, when useLiveQuery hasn't
    // resolved yet and `paymentMethods` is []; if we cleared the params
    // right then, `metodoPorTipo` returned null and the second pass —
    // this time with the methods loaded — no longer found anything in
    // the URL. It showed up right where it hurts most: an iOS Shortcut
    // opening the app cold left the expense with no payment method, with
    // no way to recover it.
    if (paymentMethods.length === 0) return;
    // And wait for what's been learned too, for the same reason: if the
    // effect runs before Dexie answers, the index arrives empty and the
    // category the user had already corrected gets silently lost. It
    // showed up as flakiness: sometimes the Shortcut got it right and
    // sometimes it didn't.
    if (conceptIndex === undefined) return;

    let next: Prefill;
    if (text) {
      // Same interpretation as quick entry and the inbox. This used to
      // only use the keyword table, so whatever the user had corrected
      // in the app got ignored when coming in through the Shortcut.
      const { parsed: read, categoryId, paymentMethodId } = interpretText(text, todayISO(), {
        conceptIndex,
        categoryIds: categories.map((c) => c.id),
        methodRows: paymentMethods,
        defaultMethodId: settings.defaultPaymentMethodId ?? null,
      });
      next = {
        type: read.type,
        concept: read.concept || undefined,
        amountText: read.amount != null ? String(read.amount) : undefined,
        date: read.date,
        categoryId,
        paymentMethodId,
        markPaidNow: read.yaOcurrio,
        currency: read.currency,
      };
    } else {
      next = {
        type: params.get('tipo') === 'ingreso' ? 'income' : 'expense',
        concept: params.get('concepto') ?? undefined,
        amountText: (params.get('monto') ?? '').replace(/[^0-9]/g, '') || undefined,
        date: params.get('fecha') ?? undefined,
        markPaidNow: params.get('pagado') === '1' ? true : undefined,
      };
    }

    setEditing(null);
    setPrefill(next);
    setFormOpen(true);
    const cleaned = new URLSearchParams(params);
    for (const k of ['nuevo', 'tipo', 'monto', 'concepto', 'fecha', 'pagado', 'texto', 'sms']) cleaned.delete(k);
    setParams(cleaned, { replace: true });
  }, [params, setParams, paymentMethods, categories, conceptIndex, settings]);

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const methodById = useMemo(() => new Map(paymentMethods.map((m) => [m.id, m])), [paymentMethods]);

  // Searching looks at the WHOLE history; without a search, the list is
  // scoped to the visible month. Without that cap, recurring
  // transactions materialized +95 days out showed up above everything
  // and buried this week's.
  //
  // Searching (audit F-9): from 2 letters, on a deferred copy of the box so
  // typing never waits for the filter, and only the newest SEARCH_PAGE
  // matches drawn until "Ver más" (searching "a" used to draw thousands).
  const needle = useDeferredValue(query).trim().toLowerCase();
  const searching = needle.length >= MIN_SEARCH;
  const [searchLimit, setSearchLimit] = useState(SEARCH_PAGE);
  useEffect(() => { setSearchLimit(SEARCH_PAGE); }, [needle]);

  const windowKeys = useMemo(() => periodsOfMonth(cursor.y, cursor.m, schedule), [cursor, schedule]);
  const visibleRows = useMemo(() => {
    const inWindow = searching
      ? transactions.filter((t) => t.concept.toLowerCase().includes(needle))
      // As many keys as the month has periods. Asking for Q1 and Q2 by
      // hand left out transactions as soon as the periods weren't exactly two.
      // A card purchase also shows where it's PAID (Root, 2026-11-23), so
      // the month takes in purchases from earlier months paid in it.
      : withResolvedPeriods(transactions, schedule)
          .filter((t) => windowKeys.includes(t.recordPeriodKey) || (splitsAcrossPeriods(t) && windowKeys.includes(t.chargePeriodKey)));
    const filtered = applyFilters(inWindow, typeFilter, statusFilter);
    return filtered.filter((t) =>
      (!cardOnly || (t.paymentMethodId != null && methodById.get(t.paymentMethodId)?.type === 'credit'))
      && (!inboxOnly || Boolean(t.source)));
  }, [transactions, needle, searching, windowKeys, schedule, typeFilter, statusFilter, cardOnly, inboxOnly, methodById]);
  // A search draws the newest matches first, up to the limit.
  const shownRows = useMemo(() => (searching && visibleRows.length > searchLimit
    ? [...visibleRows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, searchLimit)
    : visibleRows), [visibleRows, searching, searchLimit]);
  const hiddenMatches = searching ? visibleRows.length - shownRows.length : 0;

  // The period running today, on top. In order, October 4th opened on
  // September's view with the 10th's pay period first, long finished, and
  // the one actually running (25 Sep – 9 Oct) below it. The rest stay in
  // order underneath.
  const nowKey = calculatePeriod(today, schedule).key;
  const groups = useMemo(() => {
    const all = groupByPeriod(shownRows, schedule, transactions, searching ? undefined : today, searching ? undefined : windowKeys);
    if (searching) return all;
    const current = all.filter((g) => g.key === nowKey);
    return [...current, ...all.filter((g) => g.key !== nowKey)];
  }, [shownRows, schedule, transactions, searching, nowKey, today, windowKeys]);
  const seeMore = hiddenMatches > 0 ? (
    <button
      type="button"
      data-testid="search-see-more"
      onClick={() => setSearchLimit((n) => n + SEARCH_PAGE)}
      style={{
        display: 'block', margin: '14px auto 0', minHeight: 'var(--tap)', padding: '0 18px', borderRadius: 999,
        border: 'none', background: 'var(--surface-sunken)', color: 'var(--text)', fontWeight: 600, cursor: 'pointer',
      }}
    >
      {t('action.seeMore')} ({hiddenMatches})
    </button>
  ) : null;
  // The skeleton draws as many rows and marked days as this month had last time.
  useEffect(() => {
    if (loadedTransactions === undefined || searching) return;
    rememberMovementsShape({ rows: visibleRows.length, days: [...new Set(visibleRows.map((t) => Number(t.date.slice(8, 10))))] });
  }, [loadedTransactions, searching, visibleRows]);
  const nowDaysLeft = (end: string) => daysLeftText(t, daysLeft(today, end));

  // What leaves your pocket this month (D3, 2026-11-23): a card purchase
  // counts where it's paid, never in its grey echo.
  const monthTotal = useMemo(() => {
    let income = 0;
    let expense = 0;
    const rows: Transaction[] = searching ? visibleRows : groups.flatMap((g) => g.transactions.filter((tx) => !tx.echo));
    for (const t of rows) {
      if (t.status === 'cancelled') continue;
      if (t.type === 'income') income += t.amount;
      else expense += t.amount;
    }
    return { income, expense, count: rows.length };
  }, [visibleRows, groups, searching]);

  // The echo's card takes you to its payment row: the month it's paid in,
  // that period unfolded, the row in view and lit for a moment.
  const [goTo, setGoTo] = useState<string | null>(null);
  function goToPayment(tx: Transaction) {
    if (!tx.cyclePaymentDate) return;
    if (!embedded) setCursor(periodMonthOf(tx.cyclePaymentDate, schedule));
    const key = calculatePeriod(tx.cyclePaymentDate, schedule).key;
    setCollapsed((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      saveCollapsed(next);
      return next;
    });
    setGoTo(tx.id);
  }
  useEffect(() => {
    if (!goTo) return;
    const el = document.getElementById(`pay-${goTo}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.animate?.([{ background: 'color-mix(in srgb, var(--q10) 18%, transparent)' }, { background: 'transparent' }], { duration: 1600, easing: 'ease-out' });
    setGoTo(null);
  }, [goTo, groups]); // groups: after a month change, wait for the new list
  /** The colour of the period a date falls in, as groupByPeriod paints it (even periods ochre). */
  const periodColorOf = (date: string) => (calculatePeriod(date, schedule).index % 2 === 0 ? 'var(--q25-text)' : 'var(--q10-text)');
  /** The echo of a card purchase, or nothing for any other row. */
  const echoOf = (tx: ListTx) => (tx.echo && tx.cyclePaymentDate ? {
    label: fill(t(tx.status === 'paid' ? 'transactions.echoPaid' : 'transactions.echoDue'), { date: shortDay(tx.cyclePaymentDate) }),
    color: periodColorOf(tx.cyclePaymentDate),
    onGo: () => goToPayment(tx),
  } : undefined);
  /** "2 Dic · Pago Mastercard Black", or "Pago de tarjetas" when two cards are paid that day. */
  const cardsPaidLabel = (ids: string[]) => (ids.length === 0 ? null
    : ids.length > 1 ? t('transactions.dayCardsPaid')
    : fill(t('transactions.dayCardPaid'), { card: methodById.get(ids[0]!)?.name ?? '' }));

  const inSelection = selection !== null;

  // Lista | Calendario lives in the URL (?vista=calendario), so the back
  // button, links and the old /calendario path all land on the right view.
  const calendarView = params.get('vista') === 'calendario';
  function setView(next: 'lista' | 'calendario') {
    const updated = new URLSearchParams(params);
    if (next === 'calendario') updated.set('vista', 'calendario');
    else updated.delete('vista');
    setSelection(null);
    setParams(updated, { replace: true });
  }

  // Folded groups, by period key, remembered across reloads.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(readCollapsed);
  function toggleCollapsed(key: string) {
    setCollapsed((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next[key]) delete next[key];
      saveCollapsed(next);
      return next;
    });
  }

  function selectAllVisible() {
    setSelection(new Set(shownRows.map((tx) => tx.id)));
  }

  function toggleSelection(id: string) {
    setSelection((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  /** The chosen transactions, in the order they're shown. */
  const selectedIds = useMemo(
    () => (selection ? shownRows.filter((t) => selection.has(t.id)) : []),
    [selection, shownRows],
  );
  // A shared account's rows come back from the account: they're deleted
  // there, not here (unless the user already left it). The confirmation
  // only counts what will really go.
  const activeShared = useActiveSharedGroups();
  const deletable = useMemo(
    () => selectedIds.filter((tx) => canDeleteHere(tx, activeShared)),
    [selectedIds, activeShared],
  );
  const sharedSelected = selectedIds.length - deletable.length;

  async function markSelectedPaid() {
    const pending = selectedIds.filter((tx) => tx.status !== 'paid');
    if (pending.length > 0) {
      const n = pending.length;
      const ok = await confirm({
        tone: 'pos', icon: <IconCheck size={22} stroke={2} />,
        title: t('cf.sure'),
        body: fill(t('cf.markPaidBody'), { n }),
        rows: [
          ...pending.slice(0, 3).map((tx) => ({ label: tx.concept, value: formatMoney(tx.amount) })),
          ...(n > 3 ? [{ label: fill(t('cf.andMore'), { n: n - 3 }), value: formatMoney(pending.slice(3).reduce((a, tx) => a + tx.amount, 0)) }] : []),
          { label: t('analytics.total'), value: formatMoney(pending.reduce((a, tx) => a + tx.amount, 0)) },
        ],
        confirmLabel: n === 1 ? t('cf.markPaidOne') : fill(t('cf.markPaidN'), { n }),
      });
      if (!ok) return;
    }
    setApplying(true);
    try {
      const now = new Date().toISOString();
      const changed = selectedIds.filter((tx) => tx.status !== 'paid'); // already paid: don't move its date
      for (const tx of changed) await localRepository.saveTransaction({ ...tx, status: 'paid', updatedAt: now });
      setSelection(null);
      // Reversible: no confirmation, a Deshacer instead (DIALOGOS.md §1).
      if (changed.length) {
        showToast(fill(t('cf.paidMany'), { n: changed.length }), () => {
          const later = new Date().toISOString();
          void Promise.all(changed.map((tx) => localRepository.saveTransaction({ ...tx, updatedAt: later })));
        });
      }
    } finally {
      setApplying(false);
    }
  }

  async function deleteSelected() {
    const skipped = sharedSelected > 0
      ? ' ' + fill(t(sharedSelected === 1 ? 'transactions.sharedSkippedOne' : 'transactions.sharedSkippedMany'), { n: sharedSelected })
      : '';
    if (deletable.length === 0) {
      showToast(t('transactions.sharedOnlyTitle') + '.' + skipped);
      return;
    }
    const expenses = deletable.filter((tx) => tx.type !== 'income');
    const incomes = deletable.filter((tx) => tx.type === 'income');
    const sum = (list: Transaction[]) => list.reduce((a, tx) => a + tx.amount, 0);
    // Deleting an expense gives the money back; deleting an income takes it away.
    const effect = sum(expenses) - sum(incomes);
    const n = deletable.length;
    const ok = await confirm({
      tone: 'neg', icon: <IconTrash size={22} stroke={1.8} />,
      title: n === 1 ? t('cf.deleteTxTitle') : fill(t('cf.deleteManyTitle'), { n }),
      // Which ones, not only how many: the first three by name.
      body: `${deletable.slice(0, 3).map((tx) => tx.concept).join(', ')}${n > 3 ? ` ${fill(t('cf.andMore'), { n: n - 3 })}` : ''}. ${t('cf.deleteManyBody')}${skipped}`,
      rows: [
        ...(expenses.length ? [{ label: fill(t('cf.rowExpenses'), { n: expenses.length }), value: formatMoney(sum(expenses)), tone: 'neg' as const }] : []),
        ...(incomes.length ? [{ label: fill(t('cf.rowIncomes'), { n: incomes.length }), value: formatMoney(sum(incomes)), tone: 'pos' as const }] : []),
        { label: t('cf.rowEffect'), value: formatSigned(effect, effect < 0 ? -1 : 1) },
      ],
      confirmLabel: n === 1 ? t('action.delete') : fill(t('cf.deleteN'), { n }),
    });
    if (!ok) return;
    setApplying(true);
    try {
      // All or nothing: a reload half way must not leave part of the selection behind.
      await db.transaction('rw', [db.transactions, db.reminders, db.deletions], async () => {
        for (const tx of deletable) await localRepository.deleteTransaction(tx.id);
      });
      setSelection(null);
    } finally {
      setApplying(false);
    }
  }

  // A shared account's month row opens the account; everything else, its form.
  function openTx(tx: Transaction) {
    if (isSharedMonth(tx) && tx.sharedGroupId) navigate(`/compartidas/${tx.sharedGroupId}`);
    else { setEditing(tx); setFormOpen(true); }
  }

  // The last pending purchase of a statement asks which account paid it (D2, 2026-11-23).
  const accounts = useMemo(() => paymentMethods.filter((m) => m.type !== 'credit'), [paymentMethods]);
  const [closing, setClosing] = useState<{ tx: Transaction; cardId: string; paymentDate: string; amount: number } | null>(null);
  async function closeStatement(fromId: string | null) {
    if (!closing) return;
    const { tx, cardId, paymentDate, amount } = closing;
    setClosing(null);
    const now = nowISO();
    const payment = fromId ? cardPaymentRow({
      cardId, paymentDate, fromId, amount, today,
      concept: fill(t('card.paymentConcept'), { name: methodById.get(cardId)?.name ?? '' }), now,
    }) : null;
    await localRepository.saveTransaction({ ...tx, status: 'paid', updatedAt: now });
    if (payment) await localRepository.saveTransaction(payment);
    showToast(t('cf.paidOne'), () => {
      void localRepository.saveTransaction({ ...tx, updatedAt: nowISO() });
      if (payment) void localRepository.deleteTransaction(payment.id);
    });
  }

  async function togglePaid(tx: Transaction) {
    if (isSharedMonth(tx)) return openTx(tx);
    const closes = accounts.length > 0 ? closesStatement(tx, transactions) : null;
    if (closes) { setClosing({ tx, ...closes }); return; }
    const paid = tx.status !== 'paid';
    await localRepository.saveTransaction({ ...tx, status: paid ? 'paid' : 'pending', updatedAt: new Date().toISOString() });
    // Reversible: no confirmation, a Deshacer instead (DIALOGOS.md §1).
    showToast(t(paid ? (tx.type === 'income' ? 'cf.receivedOne' : 'cf.paidOne') : 'cf.pendingOne'), () => {
      void localRepository.saveTransaction({ ...tx, updatedAt: new Date().toISOString() });
    });
  }

  // One write at a time (audit FE-2): a double tap on Guardar, Duplicar or
  // Eliminar wrote twice. A failure says so and the form stays open.
  const writingRef = useRef(false);
  async function once(fn: () => Promise<void>) {
    if (writingRef.current) return;
    writingRef.current = true;
    try { await runSafe(fn); } finally { writingRef.current = false; }
  }

  function handleSave(tx: Transaction, installmentPlan?: { installments: number; installmentAmount?: number }) {
    return once(() => saveTx(tx, installmentPlan));
  }

  async function saveTx(tx: Transaction, installmentPlan?: { installments: number; installmentAmount?: number }) {
    if (installmentPlan && installmentPlan.installments > 1) {
      const method = tx.paymentMethodId ? paymentMethods.find((m) => m.id === tx.paymentMethodId) : undefined;
      await createInstallmentPlan(tx, installmentPlan.installments, method, installmentPlan.installmentAmount);
      closeForm();
      return;
    }
    await localRepository.saveTransaction(tx);
    void maybeScheduleReminder(tx, settings).catch((e: unknown) => {
      console.error(t('transactions.couldNotScheduleReminder'), e);
    });
    closeForm();
  }

  /** Deleting one installment deletes the entire plan: one with a hole
   *  at installment 7 means nothing, and silently throws off the limit. */
  function handleDelete() {
    return once(deleteTx);
  }

  async function deleteTx() {
    if (!editing) return;
    const plan = editing.installmentGroupId && (editing.installmentCount ?? 1) > 1;
    const ok = await confirm({
      tone: 'neg', icon: <IconTrash size={22} stroke={1.8} />,
      title: t('cf.deleteTxTitle'),
      body: fill(t(plan ? 'cf.deletePlanBody' : 'cf.deleteTxBody'), {
        concept: editing.concept, amount: formatMoney(editing.amount), n: editing.installmentCount ?? 1,
      }),
      confirmLabel: t('action.delete'),
    });
    if (!ok) return;
    await deleteInstallmentPlan(editing);
    closeForm();
  }

  function handleDuplicate() {
    return once(duplicateTx);
  }

  async function duplicateTx() {
    if (!editing) return;
    const now = new Date().toISOString();
    await localRepository.saveTransaction({
      ...editing,
      id: crypto.randomUUID(),
      // A copy is a plain movement of its own: kept as an occurrence it
      // collides with the original on [recurringRuleId+periodKey] and the
      // save throws; kept in an installment plan it doubles one installment.
      recurringRuleId: undefined,
      periodKey: undefined,
      installmentGroupId: undefined,
      installmentNumber: undefined,
      installmentCount: undefined,
      purchaseDate: undefined,
      status: 'pending',
      quincenaKey: null,
      createdAt: now,
      updatedAt: now,
    });
    closeForm();
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    setPrefill(undefined);
  }

  async function handleLoadDemo() {
    setLoadingDemo(true);
    try {
      await seedDemoTransactions();
    } finally {
      setLoadingDemo(false);
    }
  }

  const nav = (
    <MonthNav
      compact={Boolean(embedded)}
      bare={!embedded}
      label={`${monthName(shown.m).slice(0, 3)} ${shown.y}`}
      widthSample={widestMonthLabel(true)}
      todayIsAhead={cursor.y * 12 + cursor.m < todayYear * 12 + todayMonth}
      onPrev={() => setCursor((c) => shiftMonth(c.y, c.m, -1))}
      onNext={() => setCursor((c) => shiftMonth(c.y, c.m, 1))}
      onToday={isCurrentMonth ? undefined : () => setCursor({ y: todayYear, m: todayMonth })}
    />
  );

  const selectedLabel = t('transactions.nSelected')
    .replace('{n}', String(selectedIds.length))
    .replace('{s}', selectedIds.length === 1 ? '' : 's');
  const dialogs = (<>
      {closing && <PayFromSheet accounts={accounts} onPick={(id) => void closeStatement(id)} onClose={() => setClosing(null)} />}
      {formOpen && (
        <TransactionForm
          existing={editing}
          prefill={editing ? undefined : prefill}
          categories={categories}
          paymentMethods={paymentMethods}
          defaultPaymentMethodId={settings.defaultPaymentMethodId ?? paymentMethods.find((m) => m.isDefault)?.id ?? null}
          mainCurrency={settings.currency}
          quickCurrencies={settings.quickCurrencies}
          onSave={handleSave}
          onDelete={editing ? handleDelete : undefined}
          onDuplicate={editing ? handleDuplicate : undefined}
          onCancel={closeForm}
          onRecurring={editing ? undefined : () => { closeForm(); navigate('/ajustes/recurrentes?nuevo=1'); }}
        />
      )}
  </>);

  if (embedded) {
    const filterChips = transactions.length > 0 && (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <Chip small activeRecognizer={typeFilter === 'todos' && statusFilter === 'todos' && !cardOnly && !inboxOnly}
          onClick={() => { setTypeFilter('todos'); setStatusFilter('todos'); setCardOnly(false); setInboxOnly(false); }}>{t('filter.all')}</Chip>
        <Chip small activeRecognizer={typeFilter === 'expense'} onClick={() => setTypeFilter(typeFilter === 'expense' ? 'todos' : 'expense')}>{t('filter.expenses')}</Chip>
        <Chip small activeRecognizer={typeFilter === 'income'} onClick={() => setTypeFilter(typeFilter === 'income' ? 'todos' : 'income')}>{t('filter.income')}</Chip>
        <Chip small activeRecognizer={statusFilter === 'pendientes'} onClick={() => setStatusFilter(statusFilter === 'pendientes' ? 'todos' : 'pendientes')}>{t('filter.pending')}</Chip>
        <Chip small activeRecognizer={statusFilter === 'pagados'} onClick={() => setStatusFilter(statusFilter === 'pagados' ? 'todos' : 'pagados')}>{t('filter.paid')}</Chip>
        <Chip small activeRecognizer={cardOnly} onClick={() => setCardOnly(!cardOnly)}>{t('filter.card')}</Chip>
        <Chip small activeRecognizer={inboxOnly} onClick={() => setInboxOnly(!inboxOnly)}>{t('filter.inbox')}</Chip>
      </div>
    );
    return (
      <section
        aria-label={t('transactions.title')}
        style={{
          background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 20,
          padding: '20px 22px', minWidth: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <h2 style={{ flex: 1, margin: 0, fontSize: 'var(--fs-22)', fontWeight: 700 }}>{t('transactions.title')}</h2>
          {!calendarView && transactions.length > 0 && (
            <button
              type="button"
              onClick={() => setSelection(inSelection ? null : new Set())}
              style={{
                height: 32, padding: '0 12px', borderRadius: 10, border: '1px solid var(--line-strong)',
                background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer',
              }}
            >
              {inSelection ? t('action.cancel') : t('action.select')}
            </button>
          )}
          <div style={{ width: 220, flex: 'none' }}>
            <Segmented
              size="s"
              labelSize={13}
              label={t('transactions.view')}
              value={calendarView ? 'calendario' : 'lista'}
              onChange={setView}
              options={[
                { value: 'lista', label: t('transactions.viewList') },
                { value: 'calendario', label: t('transactions.viewCalendar') },
              ]}
            />
          </div>
        </div>

        {calendarView ? (
          <div style={{ marginTop: 16 }}>
            <CalendarView year={shown.y} month={shown.m} wide />
          </div>
        ) : (<>
          <div style={{ marginTop: 12 }}>{filterChips}</div>
          {transactions.length > 0 && (
            <div className="figures" style={{ display: 'flex', gap: 16, marginTop: 10, fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
              <span>
                {monthTotal.count} {monthTotal.count === 1 ? t('transactions.transaction') : t('transactions.transactionsPl')}
              </span>
              <span style={{ color: 'var(--positive-text)', fontWeight: 700 }}>+ {formatMoney(monthTotal.income)}</span>
              <span style={{ color: 'var(--danger-text)', fontWeight: 700 }}>− {formatMoney(monthTotal.expense)}</span>
            </div>
          )}

          {inSelection && (
            <div
              role="toolbar"
              aria-label={t('transactions.selectionActions')}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, marginTop: 12,
                padding: '8px 8px 8px 14px', borderRadius: 14,
                background: 'var(--q10-soft)', border: '1px solid var(--q10)',
              }}
            >
              <span className="figures" style={{ flex: 1, fontSize: 'var(--fs-15)', fontWeight: 600 }}>{selectedLabel}</span>
              <button type="button" onClick={selectAllVisible} style={{ ...buttonText, minHeight: 32, padding: '0 12px' }}>
                {t('transactions.selectAll')}
              </button>
              <button
                type="button"
                onClick={markSelectedPaid}
                disabled={selectedIds.length === 0 || applying}
                style={{ ...actionStyle(selectedIds.length > 0 && !applying, 'var(--q10)', 'var(--q10-text)'), minHeight: 32 }}
              >
                {t('desk.markPaid')}
              </button>
              <button
                type="button"
                onClick={() => void deleteSelected()}
                disabled={selectedIds.length === 0 || applying}
                style={{ ...actionStyle(selectedIds.length > 0 && !applying, 'var(--danger)', 'var(--danger-text)'), minHeight: 32 }}
              >
                {t('action.delete')}
              </button>
            </div>
          )}

          {transactions.length === 0 ? (
            <div style={{ marginTop: 16 }}>
              {/* Inicio's column beside this one already offers the sample data. */}
              <EmptyState title={t('transactions.emptyTitle')} body={t('transactions.emptyBody')} />
            </div>
          ) : groups.length === 0 ? (
            <div style={{ marginTop: 16 }}>
              <EmptyState
                title={searching ? t('transactions.noResultsTitle') : t('transactions.empty')}
                body={searching
                  ? `${t('transactions.nothingMatches')} "${query}".`
                  : `${t('transactions.noTransactionsThisMonth')} ${monthInSentence(shown.m)} ${shown.y}.`}
              />
            </div>
          ) : (<>
            <div
              aria-hidden
              style={{
                display: 'grid', gridTemplateColumns: TABLE_COLUMNS, gap: 12, padding: '16px 8px 8px', marginTop: 6,
                fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-faint)', borderBottom: '1px solid var(--line)',
              }}
            >
              <span />
              <span>{t('desk.colConcept')}</span>
              <span>{t('desk.colDate')}</span>
              <span>{t('desk.colMethod')}</span>
              <span>{t('desk.colStatus')}</span>
              <span style={{ textAlign: 'right' }}>{t('desk.colAmount')}</span>
            </div>
            {groups.map((group) => {
              const isCollapsed = collapsed[group.key] === true;
              return (
                <div key={group.key}>
                  <button
                    type="button"
                    onClick={() => toggleCollapsed(group.key)}
                    aria-expanded={!isCollapsed}
                    aria-label={fill(t('transactions.collapseGroup'), { group: group.label })}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '16px 8px 8px',
                      border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
                    }}
                  >
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, flex: 'none', background: `var(${group.colorVar})` }} />
                    <span style={{ fontWeight: 700, fontSize: 'var(--fs-15)', color: `var(${group.colorVar}-text)` }}>{group.label}</span>
                    <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-faint)' }}>{group.rangeLabel}</span>
                    {group.key === nowKey && <NowBadge text={`${t('period.now')} · ${nowDaysLeft(group.end)}`} />}
                    <span style={{ flex: 1 }} />
                    <span className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
                      {isCollapsed
                        ? fill(t(realCount(group.transactions) === 1 ? 'transactions.collapsedSummaryOne' : 'transactions.collapsedSummary'), { n: realCount(group.transactions), amount: formatMoney(group.balance.remainder) })
                        : <>{t('transactions.remaining')}{' '}
                            <b style={{ color: group.balance.remainder >= 0 ? 'var(--positive-text)' : 'var(--danger-text)' }}>
                              {formatMoney(group.balance.remainder)}
                            </b></>}
                    </span>
                    <IconChevronDown
                      size={18}
                      stroke={2}
                      aria-hidden
                      style={{
                        flex: 'none', color: 'var(--text-faint)',
                        transform: isCollapsed ? 'rotate(-90deg)' : 'none',
                        transition: 'transform var(--dur-fast) var(--ease-spring-out)',
                      }}
                    />
                  </button>
                  {!isCollapsed && withFreshFirst(group.transactions, fresh).map((tx) => (
                    <TransactionTableRow
                      key={`${tx.id}${tx.echo ? ':echo' : ''}`}
                      echo={echoOf(tx)}
                      boughtOn={tx.listDate ? tx.date : undefined}
                      tx={tx}
                      fresh={fresh.has(tx.id)}
                      category={tx.categoryId ? categoryById.get(tx.categoryId) : undefined}
                      paymentMethod={tx.paymentMethodId ? methodById.get(tx.paymentMethodId) : undefined}
                      onTogglePaid={() => togglePaid(tx)}
                      hasReminder={reminderIds.has(tx.id) && ownReminder(tx)}
                    hideStatus={statusFilter === 'pendientes' && tx.status === 'pending'}
                      onOpen={() => openTx(tx)}
                      selected={selection?.has(tx.id)}
                      onSeleccionar={inSelection ? () => toggleSelection(tx.id) : undefined}
                    />
                  ))}
                </div>
              );
            })}
            {seeMore}
          </>)}
        </>)}
        {dialogs}
      </section>
    );
  }

  if (loadedTransactions === undefined) {
    return (
      <Screen title={t('transactions.title')} back={{ label: t('nav.home'), to: '/' }}>
        <MovementsSkeletonBody calendar={calendarView} />
      </Screen>
    );
  }

  return (
    <Screen
      title={inSelection ? selectedLabel : t('transactions.title')}
      back={inSelection ? undefined : { label: t('nav.home'), to: '/' }}
      backAction={inSelection ? (
        // Esencial, as in Fotos: "Todos" on the left, "Listo" on the right.
        <span style={{ flex: 1, display: 'flex', justifyContent: 'space-between' }}>
          <button type="button" onClick={selectAllVisible} style={buttonText}>{t('transactions.selectAll')}</button>
          <button type="button" onClick={() => setSelection(null)} style={buttonText}>{t('transactions.done')}</button>
        </span>
      ) : searching ? undefined : nav}
      right={inSelection ? undefined : (
        // Design review 2026-11-10: the month rides beside "‹ Inicio" and these three
        // round buttons beside the title, so the list starts a row and a half higher.
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Lista | Calendario: one round button; pressed, the calendar shows. */}
          <button
            type="button"
            aria-label={t('transactions.viewCalendar')}
            className="hit"
            aria-pressed={calendarView}
            onClick={() => setView(calendarView ? 'lista' : 'calendario')}
            style={{
              ...roundButton,
              background: calendarView ? 'var(--text)' : 'var(--surface)',
              color: calendarView ? 'var(--paper)' : 'var(--text)',
            }}
          >
            <IconCalendar size={17} stroke={1.9} aria-hidden />
          </button>
          {/* Viajes (VIAJES.md). While a trip runs it is filled and reads "En viaje". */}
          <button
            type="button"
            className="hit"
            aria-label={tripNow ? t('trips.onTrip') : t('trips.title')}
            onClick={() => navigate(tripNow ? `/viajes/${tripNow.id}` : '/viajes')}
            style={{
              ...roundButton,
              background: tripNow ? 'var(--q10)' : 'var(--surface)',
              color: tripNow ? 'var(--on-accent)' : 'var(--text)',
            }}
          >
            <IconPlane size={17} stroke={1.9} aria-hidden />
          </button>
          {!calendarView && transactions.length > 0 && (
            <button type="button" className="hit" aria-label={t('action.select')} onClick={() => setSelection(new Set())} style={roundButton}>
              <IconListCheck size={17} stroke={1.9} aria-hidden />
            </button>
          )}
        </span>
      )}
    >

      {calendarView ? <div style={{ marginTop: 18 }}><CalendarView year={shown.y} month={shown.m} /></div> : (<>
      {transactions.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <label
          style={{
            flex: 1, minWidth: 0,
            display: 'flex', alignItems: 'center', gap: 8, height: 42, padding: '0 14px',
            borderRadius: 14, border: 'none', background: 'var(--surface-sunken)', color: 'var(--text-faint)',
          }}
        >
          <IconSearch size={17} stroke={2} aria-hidden style={{ flex: 'none' }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            // Short placeholder so it isn't cut at 390 px; the label keeps the scope (F-19).
            placeholder={t('transactions.searchShort')}
            aria-label={t('transactions.search')}
            type="search"
            style={{
              flex: 1, minWidth: 0, height: '100%', border: 'none', outline: 'none',
              background: 'none', color: 'var(--text)', fontSize: 'var(--fs-17)', padding: 0,
            }}
          />
        </label>
        </div>
      )}

      {transactions.length > 0 && (
        <div className="noscroll" data-testid="movements-filters" style={{ display: 'flex', gap: 8, margin: '12px calc(-1 * var(--gap-l)) 0', padding: '0 var(--gap-l)', overflowX: 'auto', overflowY: 'hidden', overscrollBehaviorX: 'contain', scrollbarWidth: 'none' }}>
          <Chip activeRecognizer={statusFilter === 'pendientes'} onClick={() => setStatusFilter(statusFilter === 'pendientes' ? 'todos' : 'pendientes')}>{t('filter.pending')}</Chip>
          <Chip activeRecognizer={typeFilter === 'todos' && statusFilter === 'todos' && !cardOnly && !inboxOnly}
            onClick={() => { setTypeFilter('todos'); setStatusFilter('todos'); setCardOnly(false); setInboxOnly(false); }}>{t('filter.all')}</Chip>
          <Chip activeRecognizer={typeFilter === 'expense'} onClick={() => setTypeFilter(typeFilter === 'expense' ? 'todos' : 'expense')}>{t('filter.expenses')}</Chip>
          <Chip activeRecognizer={typeFilter === 'income'} onClick={() => setTypeFilter(typeFilter === 'income' ? 'todos' : 'income')}>{t('filter.income')}</Chip>
          <Chip activeRecognizer={statusFilter === 'pagados'} onClick={() => setStatusFilter(statusFilter === 'pagados' ? 'todos' : 'pagados')}>{t('filter.paid')}</Chip>
          <Chip activeRecognizer={cardOnly} onClick={() => setCardOnly(!cardOnly)}>{t('filter.card')}</Chip>
          <Chip activeRecognizer={inboxOnly} onClick={() => setInboxOnly(!inboxOnly)}>{t('filter.inbox')}</Chip>
        </div>
      )}

      {tripNow && !inSelection && !searching && (
        <div style={{ marginTop: 14 }}>
          <TripCard trip={tripNow} rows={tripRows} onOpen={() => navigate(`/viajes/${tripNow.id}`)} highlight />
        </div>
      )}

      {/* Summary of the visible month — context before the list.
          In two lines, not one: at iPhone width, the count, the two
          amounts and the button don't fit together — "8 transactions"
          used to wrap into two lines and the numbers ended up cramped
          against the edge. */}
      {!searching && transactions.length > 0 && (
        <div
          className="figures"
          style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, margin: '12px 2px 4px', fontSize: 'var(--fs-13)' }}
        >
          <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
            {monthTotal.count} {monthTotal.count === 1 ? t('transactions.transaction') : t('transactions.transactionsPl')}
          </span>
          <span style={{ display: 'flex', gap: 10, fontWeight: 700, whiteSpace: 'nowrap' }}>
            <span style={{ color: 'var(--positive-text)' }}>+ {formatMoney(monthTotal.income)}</span>
            <span style={{ color: 'var(--danger-text)' }}>− {formatMoney(monthTotal.expense)}</span>
          </span>
        </div>
      )}

      {transactions.length === 0 ? (
        <EmptyState
          title={t('transactions.emptyTitle')}
          body={t('transactions.emptyBody')}
          action={{ label: loadingDemo ? t('home.loading') : t('home.loadSample'), onClick: handleLoadDemo }}
        />
      ) : groups.length === 0 ? (
        statusFilter === 'pendientes' && !searching ? (
          <EmptyState
            title={t('transactions.nothingPendingTitle')}
            body={t('transactions.nothingPendingBody')}
            action={{ label: t('transactions.seeAll'), onClick: () => setStatusFilter('todos') }}
          />
        ) : (
        <EmptyState
          title={searching ? t('transactions.noResultsTitle') : t('transactions.empty')}
          body={searching
            ? `${t('transactions.nothingMatches')} "${query}".`
            : `${t('transactions.noTransactionsThisMonth')} ${monthInSentence(shown.m)} ${shown.y}.`}
        />
        )
      ) : (
        groups.map((group) => {
          const isCollapsed = collapsed[group.key] === true;
          return (
          <section key={group.key} style={{ marginTop: 14 }}>
            {/* The header sits OUTSIDE the card, so the card only holds
                rows and "Restante". It's a button: tapping it folds the
                group, and the fold survives a reload (by period key). */}
            <button
              type="button"
              onClick={() => toggleCollapsed(group.key)}
              aria-expanded={!isCollapsed}
              aria-label={fill(t('transactions.collapseGroup'), { group: group.label })}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                minHeight: 'var(--tap)', padding: '0 6px 10px',
                background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left',
                color: 'var(--text)',
              }}
            >
              {/* Prototype 1a: open, a dot and the name over its range;
                  folded, the dot goes and the remainder shows on the right. */}
              {!isCollapsed && <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, flex: 'none', background: `var(${group.colorVar})` }} />}
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '2px 8px' }}>
                  <span style={{ fontWeight: 700, fontSize: 'var(--fs-15)', color: `var(${group.colorVar}-text)`, whiteSpace: 'nowrap' }}>{group.label}</span>
                  {group.key === nowKey && <NowBadge text={`${t('period.now')} · ${nowDaysLeft(group.end)}`} />}
                </span>
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{group.rangeLabel}</span>
              </span>
              {isCollapsed && (
                <span className="figures" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1, flex: 'none' }}>
                  <span style={{ fontSize: 'var(--fs-15)', fontWeight: 700, color: group.balance.remainder >= 0 ? 'var(--positive-text)' : 'var(--danger-text)' }}>
                    {formatMoney(group.balance.remainder)}
                  </span>
                  <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)' }}>
                    {fill(t(realCount(group.transactions) === 1 ? 'transactions.nTxOne' : 'transactions.nTx'), { n: realCount(group.transactions) })}
                  </span>
                </span>
              )}
              <IconChevronDown
                size={16}
                stroke={2}
                aria-hidden
                style={{
                  flex: 'none', color: 'var(--text-faint)',
                  transform: isCollapsed ? 'none' : 'rotate(180deg)',
                  transition: 'transform var(--dur-fast) var(--ease-spring-out)',
                }}
              />
            </button>

            {isCollapsed ? null : (
            <div
              style={{
                // Neutral surface, not a tinted block: the pay period's
                // color lives in the dot and the label. Tinting the whole
                // area made the background compete with the amounts,
                // which are what you came here to read.
                background: 'var(--surface)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-card)',
                overflow: 'hidden',
              }}
              className="divided"
            >

              {groupByDay(group.transactions).map((day) => (<Fragment key={day.date}>
                {/* Esencial: the day and its net, "HOY · +$219.100". */}
                <div
                  data-testid="day-header"
                  className="figures"
                  style={{
                    display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 14px 6px',
                    background: 'var(--paper)', fontSize: 'var(--fs-12)', fontWeight: 600, letterSpacing: '0.02em',
                    color: 'var(--text-faint)', textTransform: 'uppercase',
                  }}
                >
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {relativeDayLabel(day.date, today, t)}
                    {cardsPaidLabel(day.cardsPaid) && <> · <span style={{ color: periodColorOf(day.date) }}>{cardsPaidLabel(day.cardsPaid)}</span></>}
                  </span>
                  <span style={{ flex: 'none' }}>
                    {(day.net !== 0 || day.onCard === 0) && (
                      <span style={{ color: day.net > 0 ? 'var(--positive-text)' : 'var(--text-faint)' }}>{formatSigned(day.net)}</span>
                    )}
                    {day.onCard > 0 && (
                      <span data-testid="day-on-card" style={{ color: 'var(--text-faint)', fontWeight: 500 }}>
                        {day.net !== 0 ? ' · ' : ''}{fill(t('transactions.dayOnCard'), { amount: formatMoney(day.onCard) })}
                      </span>
                    )}
                  </span>
                </div>
                {day.transactions.map((tx) => (
                  <TransactionRow
                    key={`${tx.id}${tx.echo ? ':echo' : ''}`}
                    echo={echoOf(tx)}
                    boughtOn={tx.listDate ? tx.date : undefined}
                    tx={tx}
                    category={tx.categoryId ? categoryById.get(tx.categoryId) : undefined}
                    paymentMethod={tx.paymentMethodId ? methodById.get(tx.paymentMethodId) : undefined}
                    onTogglePaid={() => togglePaid(tx)}
                    hasReminder={reminderIds.has(tx.id) && ownReminder(tx)}
                    hideStatus={statusFilter === 'pendientes' && tx.status === 'pending'}
                    onOpen={() => openTx(tx)}
                    selected={selection?.has(tx.id)}
                    onSeleccionar={inSelection ? () => toggleSelection(tx.id) : undefined}
                  />
                ))}
              </Fragment>))}

              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px', fontSize: 'var(--fs-15)' }}>
                <span style={{ color: 'var(--text-muted)' }}>{t('transactions.remaining')}</span>
                <span className="figures" style={{ fontWeight: 700, color: group.balance.remainder >= 0 ? 'var(--positive-text)' : 'var(--danger-text)' }}>
                  {formatMoney(group.balance.remainder)}
                </span>
              </div>
            </div>
            )}
          </section>
          );
        }).concat(seeMore ? [<Fragment key="see-more">{seeMore}</Fragment>] : [])
      )}
      </>)}

      {inSelection && !embedded && (
        // Design review 2026-11-10: while selecting, the bar at the bottom is the
        // actions bar. It covers the tab bar and its +: one blue button, red only as text.
        <div
          role="toolbar"
          aria-label={t('transactions.selectionActions')}
          style={{
            position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 45,
            padding: '12px 14px calc(var(--safe-bottom) + 12px)',
            background: 'var(--surface)', borderTop: '1px solid var(--line)',
          }}
        >
          <div style={{ maxWidth: 560, marginInline: 'auto', display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 10 }}>
            <button
              type="button"
              onClick={() => void deleteSelected()}
              disabled={selectedIds.length === 0 || applying}
              style={barAction(selectedIds.length > 0 && !applying, false)}
            >
              <IconTrash size={17} stroke={2} aria-hidden />
              {t('action.delete')}
            </button>
            <button
              type="button"
              onClick={() => void markSelectedPaid()}
              disabled={selectedIds.length === 0 || applying}
              style={barAction(selectedIds.length > 0 && !applying, true)}
            >
              <IconCheck size={17} stroke={2.4} aria-hidden />
              {t('transactions.markPaidMany')}
            </button>
          </div>
        </div>
      )}

      {dialogs}
    </Screen>
  );
}

const roundButton: React.CSSProperties = {
  width: 36, height: 36, padding: 0, borderRadius: 999, border: 'none', cursor: 'pointer',
  display: 'grid', placeItems: 'center', background: 'var(--surface)', color: 'var(--text)',
  boxShadow: 'var(--shadow-1)',
};

/** A movement with a reminder of its own (not the general one): only those show the bell. */
/** Rows that are movements of this period: a card echo is counted where it's paid. */
function realCount(list: readonly ListTx[]): number {
  return list.filter((tx) => !tx.echo).length;
}

function ownReminder(tx: Transaction): boolean {
  return typeof tx.reminder === 'object' && tx.reminder !== null;
}

/** The selection bar's buttons: the blue one acts, deleting is an outline with red text. */
function barAction(on: boolean, primary: boolean): React.CSSProperties {
  return {
    height: 50, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    border: primary ? 'none' : '1px solid var(--line-strong)',
    background: primary ? (on ? 'var(--q10)' : 'var(--surface-sunken)') : 'none',
    color: !on ? 'var(--text-faint)' : primary ? 'var(--on-accent)' : 'var(--danger-text)',
    fontWeight: 700, fontSize: 'var(--fs-15)', cursor: on ? 'pointer' : 'not-allowed',
  };
}

const buttonText: React.CSSProperties = {
  border: 'none', background: 'none', color: 'var(--q10-text)',
  fontSize: 'var(--fs-15)', fontWeight: 600, cursor: 'pointer',
  minHeight: 'var(--tap)', padding: '0 4px',
};

/**
 * The border uses the identity color and the TEXT its -text variant.
 * It's not a whim: iOS green and red on white give 2.2:1 and 3.5:1,
 * below the 4.5:1 that text needs to be readable.
 */
function actionStyle(activeRecognizer: boolean, borde: string, text: string): React.CSSProperties {
  return {
    flex: 'none', minHeight: 40, padding: '0 14px', borderRadius: 14,
    border: `1px solid ${activeRecognizer ? borde : 'var(--line)'}`,
    background: 'transparent',
    color: activeRecognizer ? text : 'var(--text-faint)',
    fontWeight: 600, fontSize: 'var(--text-base)',
    cursor: activeRecognizer ? 'pointer' : 'not-allowed',
  };
}

/** Filter chip. Toggles: tapping it again turns it off. */
function Chip({ activeRecognizer, onClick, children, small = false }: {
  activeRecognizer: boolean; onClick: () => void; children: React.ReactNode;
  /** Desktop table (prototype 2a): 32px, 13px. */
  small?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activeRecognizer}
      // One chip style for the whole app (F-14): .chip in index.css.
      className="chip hit"
      data-active={activeRecognizer || undefined}
      style={small ? { height: 32, padding: '0 13px' } : { fontSize: 'var(--fs-15)', padding: '0 14px' }}
    >
      {children}
    </button>
  );
}

/** A search starts at this many letters, and draws this many matches per page (audit F-9). */
const MIN_SEARCH = 2;
const SEARCH_PAGE = 200;

/** localStorage key of the folded period groups: { [periodKey]: true }. */
const COLLAPSED_KEY = 'movimientos.collapsed';

function readCollapsed(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(COLLAPSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function saveCollapsed(value: Record<string, boolean>): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(value));
  } catch {
    // Private mode or storage full: folding just won't be remembered.
  }
}

/** What was just recorded from the inbox goes first; the rest keep their order. */
function withFreshFirst<T extends Transaction>(list: T[], fresh: ReadonlySet<string>): T[] {
  if (fresh.size === 0) return list;
  return [...list].sort((a, b) => Number(fresh.has(b.id)) - Number(fresh.has(a.id)));
}

/** "Ahora · faltan 5 días", beside the pay period running today. */
function NowBadge({ text }: { text: string }) {
  return (
    <span
      data-testid="period-now"
      style={{
        fontSize: 'var(--fs-12)', fontWeight: 700, padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap',
        background: 'var(--q10-soft)', color: 'var(--q10-text)',
      }}
    >
      {text}
    </span>
  );
}
