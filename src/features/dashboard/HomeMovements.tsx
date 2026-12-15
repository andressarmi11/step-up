import { Fragment, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogo } from '@/components/ui/useDialogo';
import { runSafe } from '@/lib/runSafe';
import { useNavigate } from 'react-router-dom';
import { IconArrowRight, IconCalendar, IconCircleCheck, IconDots, IconList, IconPlane, IconSearch, IconUserDollar } from '@tabler/icons-react';
import { useT } from '@/i18n/language';
import { localRepository } from '@/data/local/localRepository';
import { useTrips } from '@/data/local/trips';
import { tripOn } from '@/features/trips/funding';
import { useReminderIds } from '@/features/notifications/useReminderIds';
import { relativeDayLabel } from '@/components/ui/MiniCalendar';
import { formatMoney, formatSigned } from '@/domain/money/format';
import { periodsOfMonth, rangeFromKey, type PayDays } from '@/domain/period/period';
import { withResolvedPeriods } from '@/domain/period/resolve';
import { addDays, parseISO, toISO, weekdayOf } from '@/domain/dates';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';
import { isCardPayment, type Category, type HomeView, type PaymentMethod, type Settings, type Transaction } from '@/domain/types';
import { buildRangeGrid } from '@/features/calendar/calendarGrid';
import { echoTextKey, groupByDay, groupByPeriod, listDateOf, periodColorOf, splitsAcrossPeriods, type ListTx } from '@/features/transactions/groupByPeriod';
import { chargeDate } from '@/domain/period/chargeDate';
import { TransactionRow } from '@/features/transactions/TransactionRow';
import { SelectionBar } from '@/features/transactions/SelectionBar';
import { useMovementActions } from '@/features/transactions/useMovementActions';

/** Rows drawn in Lista: what's left this month, then the latest days. */
const PENDING_ROWS = 8;
const RECENT_ROWS = 8;
/** How long a press takes to start Seleccionar (ms). */
const LONG_PRESS = 500;

/**
 * Inicio's Lista and Calendario (1.37.0, /mnt/project-files/inicio-movimientos).
 * The rows are Movimientos' own: the circle marks paid with Deshacer, the
 * row opens Editar (Eliminar asks "¿Seguro?"), a long press starts
 * Seleccionar with the same bar. ⋯ holds the rest of Movimientos.
 *
 * Calendario shows the month big, each day tinted by what was spent; a tap
 * folds it to that day's week with the day's rows under it.
 */
export function HomeMovements({ view, year, month, schedule, transactions, categories, paymentMethods, settings, today }: {
  view: Exclude<HomeView, 'summary'>;
  /** The pay-cycle month on screen (its keys), and the calendar month it's named after. */
  year: number; month: number;
  schedule: PayDays;
  transactions: readonly Transaction[];
  categories: readonly Category[];
  paymentMethods: readonly PaymentMethod[];
  settings: Settings;
  today: string;
}) {
  const t = useT();
  const navigate = useNavigate();
  const reminderIds = useReminderIds();
  const trip = tripOn(useTrips(), today);
  const actions = useMovementActions({ transactions, categories, paymentMethods, settings });
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const methodById = useMemo(() => new Map(paymentMethods.map((m) => [m.id, m])), [paymentMethods]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAt, setMenuAt] = useState<{ right: number; y: number; up: boolean } | null>(null);
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const inSelection = selection !== null;
  // Calendario: null = the whole month; a date = folded to its week.
  const [day, setDay] = useState<string | null>(null);

  // "Pago tarjeta" rows stay out of Inicio (Root, 2026-12-10): the purchases
  // are already there and the payment only matters to the bank match. They
  // still reach useMovementActions, so the statement owed counts them.
  const listed = useMemo(() => transactions.filter((tx) => !isCardPayment(tx)), [transactions]);

  // Every row of the pay-cycle month as Movimientos draws them: a card
  // purchase paid in another period splits into its grey echo (bought) and
  // its payment row (listed on the day it's paid).
  const rows = useMemo(() => {
    const keys = periodsOfMonth(year, month, schedule);
    const inWindow = withResolvedPeriods(listed, schedule)
      .filter((tx) => keys.includes(tx.recordPeriodKey) || (splitsAcrossPeriods(tx) && keys.includes(tx.chargePeriodKey)));
    return groupByPeriod(inWindow, schedule, [...transactions], undefined, keys).flatMap((g) => g.transactions);
  }, [transactions, listed, year, month, schedule]);

  // Calendario: the same split, by calendar day, for any date on the grid.
  const byDate = useMemo(() => {
    const map = new Map<string, ListTx[]>();
    const put = (date: string, tx: ListTx) => { const list = map.get(date) ?? []; list.push(tx); map.set(date, list); };
    for (const tx of withResolvedPeriods(listed, schedule)) {
      if (tx.status === 'cancelled') continue;
      if (splitsAcrossPeriods(tx)) {
        put(tx.date, { ...tx, echo: true });
        put(chargeDate(tx), { ...tx, listDate: chargeDate(tx) });
      } else put(tx.date, tx);
    }
    return map;
  }, [listed, schedule]);

  // What each day shows: spent (purchases, on the day they were made),
  // still to pay and income.
  const dayInfo = (date: string) => {
    const list = byDate.get(date) ?? [];
    let spent = 0;
    let due = false;
    let income = false;
    // One dot per movement, three at most (as in 0-comparacion.png): grey
    // spent, green income, an orange ring for what's left to pay.
    const dots: Array<'spent' | 'income' | 'due'> = [];
    for (const tx of list) {
      if (tx.type === 'income') { income = true; dots.push('income'); continue; }
      // "Gastaste": what was bought that day. Not a card payment, a withdrawal
      // or "Sacar" (money moving between your own places), nor a bill still
      // to pay; a card purchase counts on the day it was made (FIN-7).
      const onCard = methodById.get(tx.paymentMethodId ?? '')?.type === 'credit';
      if (!tx.listDate && !tx.savingsOut && (tx.status === 'paid' || tx.echo || onCard)) spent += tx.amount;
      if (!tx.echo && tx.status === 'pending') { due = true; dots.push('due'); } else dots.push('spent');
    }
    return { spent, due, income, dots: dots.slice(0, 3) };
  };

  const pending = useMemo(
    () => rows.filter((tx) => !tx.echo && tx.status === 'pending')
      .sort((a, b) => listDateOf(a).localeCompare(listDateOf(b)))
      .slice(0, PENDING_ROWS),
    [rows],
  );
  const recent = useMemo(
    () => groupByDay(rows.filter((tx) => (tx.echo || tx.status !== 'pending') && listDateOf(tx) <= today)
      .sort((a, b) => listDateOf(b).localeCompare(listDateOf(a)))
      .slice(0, RECENT_ROWS)),
    [rows, today],
  );

  const shownRows: ListTx[] = view === 'list'
    ? [...pending, ...recent.flatMap((d) => d.transactions)]
    : day ? byDate.get(day) ?? [] : [];
  const chosen = selection ? shownRows.filter((tx) => !tx.echo && selection.has(tx.id)) : [];

  function toggleSelection(id: string) {
    setSelection((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  // Long press = Seleccionar, choosing that row (iOS lists do the same).
  const pressRef = useRef<number | null>(null);
  // The click that ends a long press must not also open the form.
  const pressedRef = useRef(false);
  const cancelPress = () => { if (pressRef.current !== null) { window.clearTimeout(pressRef.current); pressRef.current = null; } };
  const pressProps = (tx: ListTx) => ({
    onPointerDown: () => {
      if (inSelection || tx.echo) return;
      cancelPress();
      pressRef.current = window.setTimeout(() => {
        pressRef.current = null;
        pressedRef.current = true;
        setSelection(new Set([tx.id]));
      }, LONG_PRESS);
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!pressedRef.current) return;
      pressedRef.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
    onPointerUp: cancelPress, onPointerLeave: cancelPress, onPointerCancel: cancelPress,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const row = (tx: ListTx) => (
    <div key={`${tx.id}${tx.echo ? ':echo' : ''}${tx.listDate ? ':pay' : ''}`} {...pressProps(tx)}>
      <TransactionRow
        echo={tx.echo ? {
          label: fill(t(echoTextKey(tx)), { date: shortDay(chargeDate(tx)) }),
    moved: Boolean(tx.payOn) && !tx.cyclePaymentDate,
          color: periodColorOf(chargeDate(tx), schedule),
          // Lista: Movimientos opens on its payment row, as its own echo does (FE-7).
          onGo: () => (view === 'calendar' ? setDay(chargeDate(tx)) : navigate(`/movimientos?ir=${encodeURIComponent(tx.id)}`)),
        } : undefined}
        boughtOn={tx.listDate ? tx.date : undefined}
        tx={tx}
        category={tx.categoryId ? categoryById.get(tx.categoryId) : undefined}
        paymentMethod={tx.paymentMethodId ? methodById.get(tx.paymentMethodId) : undefined}
        onTogglePaid={() => void actions.togglePaid(transactions.find((x) => x.id === tx.id) ?? tx)}
        hasReminder={reminderIds.has(tx.id) && typeof tx.reminder === 'object' && tx.reminder !== null}
        onOpen={() => actions.openTx(transactions.find((x) => x.id === tx.id) ?? tx)}
        selected={selection?.has(tx.id)}
        onSeleccionar={inSelection ? () => toggleSelection(tx.id) : undefined}
      />
    </div>
  );

  const dayHeader = (label: string, net: number, key?: string) => (
    <div
      key={key}
      data-testid="home-day-header"
      className="figures"
      style={{
        display: 'flex', justifyContent: 'space-between', gap: 8, padding: '0 4px', marginBottom: -8,
        fontSize: 'var(--fs-13)', color: 'var(--text-muted)',
      }}
    >
      <span>{label}</span>
      {net !== 0 && <span style={{ color: net > 0 ? 'var(--positive-text)' : 'var(--text-faint)' }}>{formatSigned(net)}</span>}
    </div>
  );

  const seeAll = (
    <button
      type="button"
      onClick={() => navigate(view === 'calendar' ? '/movimientos?vista=calendario' : '/movimientos')}
      style={{
        width: '100%', minHeight: 44, border: 'none', background: 'none',
        color: 'var(--q10-text)', fontSize: 'var(--fs-15)', cursor: 'pointer', fontFamily: 'inherit',
      }}
    >
      {t('home.seeAllMovements')}
    </button>
  );

  // ── Lista ───────────────────────────────────────────────────────────
  // Prototype 1.42.0: each day's label over its own card, as in Movimientos.
  const list = (<>
      {pending.length === 0 && recent.length === 0 && (
        <div style={rowsCard}><p style={{ margin: 0, padding: '12px 0', color: 'var(--text-muted)', fontSize: 'var(--fs-15)' }}>{t('home.noMovementsYet')}</p></div>
      )}
      {pending.length > 0 && (<>
        {dayHeader(t('home.leftThisMonth'), 0)}
        <div style={rowsCard} className="divided">{pending.map(row)}</div>
      </>)}
      {recent.map((d) => (
        <Fragment key={d.date}>
          {dayHeader(relativeDayLabel(d.date, today, t), d.net)}
          <div style={rowsCard} className="divided">{d.transactions.map(row)}</div>
        </Fragment>
      ))}
      {seeAll}
  </>);

  // ── Calendario ──────────────────────────────────────────────────────
  // Six rows always fit; a last row wholly in the next month is left out.
  // The pay-cycle month the title names, in whole weeks (FE-1).
  const keys = periodsOfMonth(year, month, schedule);
  const grid = buildRangeGrid(rangeFromKey(keys[0]!, schedule).start, rangeFromKey(keys[keys.length - 1]!, schedule).end);
  const week = day ? weekOf(day) : null;
  const cells = week ?? grid.map((c) => c.date);
  const inTrip = (date: string) => Boolean(trip && trip.startDate <= date && date <= trip.endDate);
  const weekdays = t('calendar.weekdays').split(',');

  // Swipe the folded week to the one before or after.
  const swipeRef = useRef<number | null>(null);
  const calendar = (
    <div style={card}>
      <div
        role="grid"
        aria-label={t('transactions.viewCalendar')}
        onTouchStart={(e) => { swipeRef.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          const start = swipeRef.current;
          swipeRef.current = null;
          const end = e.changedTouches[0]?.clientX;
          if (!day || start === null || end === undefined || Math.abs(end - start) < 40) return;
          setDay(toISO(addDays(parseISO(day), end < start ? 7 : -7)));
        }}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', padding: '10px 6px 4px', rowGap: 4 }}
      >
        {/* Rows of the grid (FE-6), without boxes of their own: the cells stay on the 7-column grid. */}
        <div role="row" style={{ display: 'contents' }}>
        {weekdays.map((w, i) => (
          <div key={i} role="columnheader" style={{ textAlign: 'center', fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-muted)', paddingBottom: 4 }}>{w}</div>
        ))}
        </div>
        {Array.from({ length: Math.ceil(cells.length / 7) }, (_, r) => cells.slice(r * 7, r * 7 + 7)).map((weekCells) => (
        <div key={weekCells[0]} role="row" style={{ display: 'contents' }}>
        {weekCells.map((date) => {
          const info = dayInfo(date);
          const out = !week && !grid.find((c) => c.date === date)?.inMonth;
          const isToday = date === today;
          const isDay = date === day;
          const tripDay = inTrip(date);
          // The day in black: the one picked, or today while none is.
          const dark = !out && (isDay || (isToday && !day));
          return (
            <button
              key={date}
              type="button"
              role="gridcell"
              data-testid={`home-day-${date}`}
              aria-selected={isDay}
              aria-current={isToday && !out ? 'date' : undefined}
              aria-label={[
                shortDay(date),
                info.spent > 0 ? fill(t('home.daySpent'), { amount: formatMoney(info.spent) }) : '',
                info.due ? t('home.leftToPay') : '',
                info.income ? t('home.legendIncome') : '',
              ].filter(Boolean).join(', ')}
              onClick={() => { setDay(isDay ? null : date); setSelection(null); }}
              style={{
                height: 48, border: 'none', padding: 0, cursor: 'pointer', font: 'inherit',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                background: tripDay ? 'var(--q10-soft)' : 'none', color: out ? 'var(--text-faint)' : 'var(--text)',
              }}
            >
              <span
                className="figures"
                style={{
                  width: 34, height: 34, borderRadius: 999, display: 'grid', placeItems: 'center',
                  fontSize: 'var(--fs-15)', fontWeight: dark ? 600 : 500,
                  background: dark ? 'var(--text)' : 'transparent',
                  color: dark ? 'var(--paper)' : isToday ? 'var(--q10-text)' : undefined,
                }}
              >
                {Number(date.slice(8, 10))}
              </span>
              <span aria-hidden style={{ height: 8, display: 'flex', alignItems: 'center', gap: 3, color: 'var(--q10-text)' }}>
                {!out && info.dots.map((k, i) => <span key={i} style={dot(k)} />)}
                {!out && tripDay && info.dots.length === 0 && <IconPlane size={9} stroke={2} />}
              </span>
            </button>
          );
        })}
        </div>
        ))}
      </div>

      {day ? (<>
        <button
          type="button"
          aria-label={t('home.backToMonth')}
          onClick={() => { setDay(null); setSelection(null); }}
          style={{ display: 'flex', justifyContent: 'center', width: '100%', padding: '6px 0 12px', border: 'none', background: 'none', cursor: 'pointer' }}
        >
          <span aria-hidden style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--line-strong)' }} />
        </button>
        {(() => {
          const list = byDate.get(day) ?? [];
          const [g] = groupByDay(list.map((tx) => ({ ...tx, listDate: day })));
          return (<div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '0 12px 12px' }}>
            {dayHeader(relativeDayLabel(day, today, t), g?.net ?? 0)}
            <div style={{ ...rowsCard, background: 'var(--surface-sunken)' }} className="divided">
              {list.length === 0
                ? <p style={{ margin: 0, padding: '12px 0', color: 'var(--text-muted)', fontSize: 'var(--fs-15)' }}>{t('home.dayEmpty')}</p>
                : list.map(row)}
            </div>
          </div>);
        })()}
        {seeAll}
      </>) : (
        <p style={{ margin: 0, padding: '4px 14px 14px', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '4px 14px', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
          <span><span aria-hidden style={{ ...dot('spent'), display: 'inline-block', marginRight: 5 }} />{t('home.legendSpent')}</span>
          <span><span aria-hidden style={{ ...dot('income'), display: 'inline-block', marginRight: 5 }} />{t('home.legendIncome')}</span>
          <span><span aria-hidden style={{ ...dot('due'), display: 'inline-block', marginRight: 5 }} />{t('home.leftToPay')}</span>
          <span style={{ flexBasis: '100%', textAlign: 'center' }}>{t('home.tapADay')}</span>
        </p>
      )}
    </div>
  );

  const menuItems: Array<{ label: string; icon: React.ReactNode; onClick: () => void; hidden?: boolean }> = [
    { label: t('action.select'), icon: <IconCircleCheck size={18} stroke={1.9} />, onClick: () => setSelection(new Set()), hidden: view === 'calendar' && !day },
    { label: t('transactions.searchShort'), icon: <IconSearch size={18} stroke={1.9} />, onClick: () => navigate('/movimientos?buscar=1') },
    { label: t('trips.title'), icon: <IconPlane size={18} stroke={1.9} />, onClick: () => navigate(trip ? `/viajes/${trip.id}` : '/viajes') },
    { label: t('loans.title'), icon: <IconUserDollar size={18} stroke={1.9} />, onClick: () => navigate('/prestamos') },
    view === 'list'
      ? { label: t('home.viewAsCalendar'), icon: <IconCalendar size={18} stroke={1.9} />, onClick: () => void runSafe(() => setView('calendar')) }
      : { label: t('home.viewAsList'), icon: <IconList size={18} stroke={1.9} />, onClick: () => void runSafe(() => setView('list')) },
    { label: t('home.seeAllMovements'), icon: <IconArrowRight size={18} stroke={1.9} />, onClick: () => navigate('/movimientos') },
  ];
  async function setView(next: Exclude<HomeView, 'summary'>) {
    setSelection(null);
    setDay(null);
    await localRepository.saveSettings({ ...settings, homeView: next });
  }

  return (
    <section aria-label={t('transactions.title')} data-testid="home-movements" data-view={view} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '8px 4px 0', position: 'relative' }}>
        <h2 style={{ fontSize: 'var(--fs-22)', fontWeight: 600, letterSpacing: '-0.015em', margin: 0 }}>
          {inSelection ? fill(t('transactions.nSelected'), { n: chosen.length, s: chosen.length === 1 ? '' : 's' }) : t('transactions.title')}
        </h2>
        {inSelection ? (
          <button type="button" onClick={() => setSelection(null)} style={textButton}>{t('action.cancel')}</button>
        ) : (
          <button
            type="button"
            aria-label={t('home.moreActions')}
            aria-expanded={menuOpen}
            onClick={(e) => {
              // The menu opens over everything (the tab bar too), below the ⋯
              // or above it when the screen has no room left underneath.
              const r = e.currentTarget.getBoundingClientRect();
              const up = window.innerHeight - r.bottom < 300;
              setMenuAt({ right: Math.max(16, window.innerWidth - r.right), y: up ? window.innerHeight - r.top + 8 : r.bottom + 8, up });
              setMenuOpen((v) => !v);
            }}
            className="hit"
            style={{
              width: 44, height: 44, padding: 0, borderRadius: 999, border: 'none', cursor: 'pointer',
              display: 'grid', placeItems: 'center', background: 'var(--surface)', color: 'var(--text)', boxShadow: '0 1px 2px rgba(0,0,0,.05)',
            }}
          >
            <IconDots size={20} stroke={1.8} aria-hidden />
          </button>
        )}
        {menuOpen && menuAt && (
          <MoreMenu at={menuAt} label={t('home.moreActions')} closeLabel={t('action.close')} items={menuItems.filter((m) => !m.hidden)} onClose={() => setMenuOpen(false)} />
        )}
      </div>

      {view === 'list' ? list : calendar}

      {inSelection && (
        <SelectionBar
          enabled={chosen.length > 0 && !actions.applying}
          count={chosen.length}
          onDelete={() => void actions.deleteMany(chosen).then((done) => { if (done) setSelection(null); })}
          onMarkPaid={() => void actions.markPaid(chosen).then((done) => { if (done) setSelection(null); })}
          onMove={() => actions.openMove(chosen, () => setSelection(null))}
        />
      )}
      {actions.dialogs}
    </section>
  );
}

/** The seven dates (Sunday first, like the grid) of the week holding `date`. */
function weekOf(date: string): string[] {
  const ymd = parseISO(date);
  const start = addDays(ymd, -weekdayOf(ymd));
  return Array.from({ length: 7 }, (_, i) => toISO(addDays(start, i)));
}

const dot = (kind: 'spent' | 'income' | 'due'): React.CSSProperties => ({
  width: 6, height: 6, borderRadius: 999, flex: 'none', boxSizing: 'border-box',
  background: kind === 'spent' ? 'var(--text-faint)' : kind === 'income' ? 'var(--positive)' : 'transparent',
  // --warning-text: 3:1 on white, the ring has to be seen (FE-6).
  border: kind === 'due' ? '1.5px solid var(--warning-text)' : 'none',
});

const card: React.CSSProperties = { background: 'var(--surface)', borderRadius: 20, overflow: 'hidden' };
const rowsCard: React.CSSProperties = { background: 'var(--surface)', borderRadius: 20, padding: '4px 16px', overflow: 'hidden' };
const textButton: React.CSSProperties = {
  border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-15)', fontWeight: 600,
  cursor: 'pointer', minHeight: 44, padding: '0 4px',
};

type MenuItem = { label: string; icon: React.ReactNode; onClick: () => void };

/**
 * The ⋯ menu, over everything (the tab bar too). Like the app's sheets
 * (useDialogo): focus goes to its first item, Tab stays inside, Escape
 * closes it and gives focus back to ⋯ (audit 2026-12-05, FE-3).
 */
function MoreMenu({ at, label, closeLabel, items, onClose }: {
  at: { right: number; y: number; up: boolean };
  label: string;
  closeLabel: string;
  items: readonly MenuItem[];
  onClose: () => void;
}) {
  const ref = useDialogo<HTMLDivElement>(onClose);
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 60 }}>
      <button type="button" tabIndex={-1} aria-label={closeLabel} onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.32)', border: 'none', padding: 0 }} />
      <div
        ref={ref}
        role="menu"
        aria-label={label}
        style={{
          position: 'absolute', right: at.right, ...(at.up ? { bottom: at.y } : { top: at.y }),
          width: 'max-content', minWidth: 230, maxWidth: 'calc(100vw - 32px)', borderRadius: 14, overflow: 'hidden',
          background: 'var(--surface)', border: '0.5px solid var(--line-strong)', boxShadow: '0 12px 40px rgba(0,0,0,.35)',
        }}
      >
        {items.map((m, i) => (
          <button
            key={m.label}
            type="button"
            role="menuitem"
            onClick={() => { onClose(); m.onClick(); }}
            style={{
              width: '100%', minHeight: 48, display: 'flex', alignItems: 'center', gap: 16, padding: '0 16px',
              border: 'none', borderTop: i ? '0.5px solid var(--line)' : 'none', background: 'none', whiteSpace: 'nowrap',
              color: 'var(--text)', font: 'inherit', fontSize: 'var(--fs-17)', textAlign: 'left', cursor: 'pointer',
            }}
          >
            <span style={{ flex: 1 }}>{m.label}</span>
            <span aria-hidden style={{ color: 'var(--text-muted)', display: 'grid' }}>{m.icon}</span>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
