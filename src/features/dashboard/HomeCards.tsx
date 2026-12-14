import { IconCalendar, IconCheck, IconChevronRight, IconMessageCircle, IconPigMoney, IconWallet } from '@tabler/icons-react';
import { lazy, Suspense, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MovementAvatar } from '@/components/ui/BrandIcon';
import { formatMoney } from '@/domain/money/format';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import type { Category, PaymentMethod, Transaction } from '@/domain/types';
import { SAVINGS_CATEGORY_ID } from '@/domain/types';
import { useLanguage, useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { Avatar } from '@/features/settings/SettingsScreen';
import { InboxButton } from '@/features/inbox/InboxButton';
import { SharedHeaderButton } from '@/features/shared/SharedHomeCard';
import { ArrivedAloneMark, ReminderMark } from '@/features/transactions/TransactionRow';
import { weekdayLabel } from './HomeHero';
import { relevantDate } from './upcoming';

/**
 * Inicio's pieces as the prototype draws them (rediseño minimalista, 1.42.0).
 * Every block is a white card (--surface, 20 px corners, 16 px inside), rows
 * are a quiet 40 px square, two lines and the amount, and the only colour is
 * the action, green for money in and amber for today.
 */

export const card: React.CSSProperties = {
  background: 'var(--surface)', borderRadius: 'var(--radius-card)', padding: 16, display: 'flex', flexDirection: 'column', width: '100%',
};
const tile: React.CSSProperties = {
  width: 40, height: 40, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)', color: 'var(--text-muted)',
};

/** A card's title row: the name left, a figure or a link right. */
export function CardHead({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, paddingBottom: 8 }}>
      <h2 style={{ margin: 0, fontSize: 'var(--fs-17)', fontWeight: 500 }}>{title}</h2>
      {right}
    </div>
  );
}

const nameStyle: React.CSSProperties = { fontSize: 'var(--fs-17)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

/** The hairline between two rows of a card, starting after the square. */
export const rowLine: React.CSSProperties = { boxShadow: 'inset 0 1px 0 var(--line)' };

/** The avatar, the day (or "Hola" in Grafito) and the name; Step up AI, Compartidas and the buzón on the right. */
// Its own chunk: the chat opens over Inicio, only when asked.
const AssistantOverlay = lazy(() => import('@/features/savings/assistant/AssistantOverlay').then((m) => ({ default: m.AssistantOverlay })));

export function HomeHeader({ name, today, hello }: { name: string; today: string; hello: boolean }) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  // Over Inicio, not a route: "‹ Inicio" leaves you where you were (Root, 2026-12-11).
  const [aiOpen, setAiOpen] = useState(false);
  return (
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48 }}>
      <button
        type="button"
        onClick={() => navigate('/ajustes/cuenta')}
        aria-label={t('home.openProfile')}
        style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, padding: 0, border: 'none', background: 'none', color: 'var(--text)', font: 'inherit', cursor: 'pointer', textAlign: 'left' }}
      >
        <Avatar name={name || 'Step up'} size={44} />
        <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{hello ? t('home.hello') : weekdayLabel(today, language)}</span>
          {/* The screen's h1 (Grafito's is the period name in its hero). */}
          {hello
            ? <span style={nameStyle}>{name || t('home.title')}</span>
            : <h1 style={{ ...nameStyle, margin: 0 }}>{name || t('home.title')}</h1>}
        </span>
      </button>
      <span style={{ display: 'flex', gap: 8, flex: 'none' }}>
        <button
          type="button"
          data-testid="home-ai"
          onClick={() => setAiOpen(true)}
          aria-label={t('ai.name')}
          className="row-hover"
          style={{ width: 44, height: 44, borderRadius: 999, border: 'none', padding: 0, background: 'var(--surface)', color: 'var(--text)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
        >
          <IconMessageCircle size={20} stroke={1.8} aria-hidden />
        </button>
        <SharedHeaderButton />
        <InboxButton />
      </span>
      {aiOpen && <Suspense fallback={null}><AssistantOverlay backLabel={t('nav.home')} onClose={() => setAiOpen(false)} /></Suspense>}
    </header>
  );
}

/** "Resumen · Esta quincena": Recibido and Gastado against the period before, then Te queda and Saldo a favor. */
export function SummaryCard({ periodTitle, received, spent, prevReceived, prevSpent, left, carry, carryNote, onCarry, onOpen }: {
  periodTitle: string;
  received: number;
  spent: number;
  prevReceived: number;
  prevSpent: number;
  left: number;
  carry: number;
  carryNote: string;
  /** Opens the Saldo a favor in its form, where the amount can be typed (1.40.0); null when there is none. */
  onCarry: (() => void) | null;
  onOpen: () => void;
}) {
  const t = useT();
  const vs = (now: number, before: number) => {
    if (before <= 0) return null;
    const pct = Math.round((now / before - 1) * 100);
    return fill(t('home.vsPrevious'), { pct: `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%` });
  };
  const cell = (label: string, value: string, color: string, note: string | null, first: boolean) => (
    <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, ...(first ? { paddingRight: 12 } : { paddingLeft: 16, borderLeft: '1px solid var(--line)' }) }}>
      <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{label}</span>
      <span className="figures" style={{ fontSize: 'var(--fs-17)', fontWeight: 500, color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</span>
      {note && <span className="figures" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{note}</span>}
    </span>
  );
  const line: React.CSSProperties = {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', minHeight: 44, borderTop: '1px solid var(--line)',
    fontSize: 'var(--fs-15)', color: 'var(--text-muted)',
  };
  return (
    <section data-testid="home-summary" data-tour="saldo" style={card}>
      <button
        type="button"
        onClick={onOpen}
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', minHeight: 44, padding: 0, border: 'none', background: 'none', color: 'var(--text)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
      >
        <span style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('home.summary')}</span>
          <span style={{ fontSize: 'var(--fs-17)', fontWeight: 500 }}>{periodTitle}</span>
        </span>
        <span aria-hidden style={{ width: 32, height: 32, borderRadius: 999, background: 'var(--surface-sunken)', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
          <IconChevronRight size={16} stroke={2} />
        </span>
      </button>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', marginTop: 16, marginBottom: 12 }}>
        {cell(t('home.received'), `${received > 0 ? '+' : ''}${formatMoney(received)}`, received > 0 ? 'var(--positive-text)' : 'var(--text-muted)', vs(received, prevReceived), true)}
        {cell(t('home.spentLabel'), formatMoney(spent), 'var(--text)', vs(spent, prevSpent), false)}
      </div>
      <div data-testid="home-left" style={line}>
        <span>{t('home.leftLabel')}</span>
        <span className="figures" style={{ fontWeight: 500, color: left < 0 ? 'var(--danger-text)' : 'var(--text)' }}>{formatMoney(left)}</span>
      </div>
      <button
        type="button"
        data-testid="home-carry"
        onClick={onCarry ?? undefined}
        disabled={!onCarry}
        aria-label={onCarry ? `${t('home.carryLabel')} ${formatMoney(carry)}. ${t('home.carryEdit')}` : undefined}
        style={{ ...line, gap: 8, padding: 0, borderLeft: 'none', borderRight: 'none', borderBottom: 'none', background: 'none', font: 'inherit', cursor: onCarry ? 'pointer' : 'default', textAlign: 'left', color: 'var(--text-muted)' }}
      >
        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, padding: carryNote ? '8px 0' : 0 }}>
          <span>{t('home.carryLabel')}</span>
          {carryNote && <span data-testid="home-carry-from" style={{ fontSize: 'var(--fs-13)' }}>{carryNote}</span>}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span className="figures" style={{ fontWeight: 500, color: carry > 0 ? 'var(--text)' : 'var(--text-muted)' }}>{formatMoney(carry)}</span>
          {onCarry && <IconChevronRight size={16} stroke={2} aria-hidden style={{ opacity: 0.6 }} />}
        </span>
      </button>
    </section>
  );
}

/** Mis ahorros as one card row: the accent square, the pockets and today's total. */
export function SavingsRow({ total, pockets, empty, onOpen }: { total: number; pockets: number; empty: boolean; onOpen: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      data-testid="home-savings"
      onClick={onOpen}
      className="row-hover"
      style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 12, padding: '12px 16px', border: 'none', color: 'var(--text)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
    >
      <span aria-hidden style={{ ...tile, background: 'var(--action)', color: 'var(--on-action)' }}><IconPigMoney size={20} stroke={1.8} /></span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500 }}>{t('home.mySavings')}</span>
        <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
          {empty ? t('home.noSavingsYet') : fill(t(pockets === 1 ? 'home.onePocket' : 'home.nPockets'), { n: pockets })}
        </span>
      </span>
      {!empty && <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 500, flex: 'none' }}>{formatMoney(total)}</span>}
      <IconChevronRight size={16} stroke={2} aria-hidden style={{ flex: 'none', color: 'var(--text-muted)' }} />
    </button>
  );
}

/** "Falta pagar": what is still due this month, each with its circle on the right. */
export function ToPayCard({ rows, total, today, categories, methods, reminderIds, onToggle, onOpen }: {
  rows: Transaction[];
  total: number;
  today: string;
  categories: Map<string, Category>;
  methods: Map<string, PaymentMethod>;
  reminderIds: Set<string>;
  onToggle: (tx: Transaction) => void;
  onOpen: () => void;
}) {
  const { t, language } = useLanguage();
  const hasIncome = rows.some((tx) => tx.type === 'income');
  return (
    <section data-testid="home-to-pay" style={card}>
      <CardHead
        title={t(hasIncome ? 'home.leftThisMonth' : 'home.toPayTitle')}
        right={<span className="figures" style={{ fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{total > 0 ? formatMoney(total) : t('home.allPaid')}</span>}
      />
      {rows.length === 0 && <p style={{ margin: 0, padding: '8px 0', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('home.nothingPending')}</p>}
      {rows.map((tx, i) => {
        const cat = tx.categoryId ? categories.get(tx.categoryId) : undefined;
        const method = tx.paymentMethodId ? methods.get(tx.paymentMethodId) : undefined;
        const isIncome = tx.type === 'income';
        const isPaid = tx.status === 'paid';
        const due = relevantDate(tx);
        const late = due < today;
        const when = fill(t(late ? 'home.dueWas' : isIncome ? 'home.arrivesOn' : 'home.dueOn'), { day: weekdayLabel(due, language) });
        const sub = [when, tx.categoryId === SAVINGS_CATEGORY_ID && !tx.savingsOut ? t('home.addsToSavings') : method?.name].filter(Boolean).join(' · ');
        return (
          <div key={tx.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, ...(i ? rowLine : {}) }}>
            <button
              type="button"
              onClick={onOpen}
              className="tx-main"
              style={{ flex: 1, minWidth: 0, minHeight: 44, display: 'flex', alignItems: 'center', gap: 12, padding: 0, border: 'none', background: 'none', color: 'var(--text)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
            >
              <MovementAvatar concept={tx.concept} icon={cat?.icon ?? (isIncome ? 'salary' : 'other')} color={cat ? categoryColor(cat) : UNCATEGORIZED_COLOR} size={40} neutral />
              <span className="tx-text" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <span className="tx-concept" style={{ minWidth: 0, fontSize: 'var(--fs-15)', fontWeight: 500, textDecoration: isPaid ? 'line-through' : 'none', color: isPaid ? 'var(--text-muted)' : 'var(--text)' }}>{tx.concept}</span>
                  {tx.source && <ArrivedAloneMark />}
                  {reminderIds.has(tx.id) && <ReminderMark />}
                </span>
                <span className="tx-meta" style={{ fontSize: 'var(--fs-13)', color: late && !isPaid ? 'var(--danger-text)' : 'var(--text-muted)' }}>{sub}</span>
              </span>
              <span className="figures tx-amt" style={{ flex: 'none', fontSize: 'var(--fs-15)', fontWeight: 500, color: isPaid ? 'var(--text-muted)' : isIncome ? 'var(--positive-text)' : 'var(--text)', textDecoration: isPaid ? 'line-through' : 'none' }}>
                {isIncome ? '+' : ''}{formatMoney(tx.amount)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onToggle(tx)}
              className="hit"
              aria-label={fill(t('transactions.markAs'), {
                c: tx.concept,
                state: isPaid
                  ? t(isIncome ? 'transactions.stateNotReceived' : 'transactions.statePending')
                  : t(isIncome ? 'transactions.stateReceived' : 'transactions.statePaid'),
              })}
              style={{
                width: 32, height: 32, borderRadius: 999, flex: 'none', padding: 0, cursor: 'pointer', display: 'grid', placeItems: 'center',
                border: `1.5px solid ${isPaid ? 'var(--positive)' : 'var(--line-strong)'}`, background: isPaid ? 'var(--positive)' : 'transparent',
                color: isPaid ? 'var(--on-accent)' : 'transparent', transition: 'background-color var(--dur-fast), border-color var(--dur-fast)',
              }}
            >
              <IconCheck size={16} stroke={2.6} aria-hidden />
            </button>
          </div>
        );
      })}
    </section>
  );
}

export type HomeFilter = 'all' | 'expense' | 'income';

/** Todos · Gastos · Ingresos, then the latest movements (Grafito: the picked day's) with Ver todo. */
export function RecentCard({ title, rows, filter, onFilter, categories, methods, onOpen, onSeeAll, emptyText }: {
  title: string;
  emptyText?: string;
  rows: Transaction[];
  filter: HomeFilter;
  onFilter: (f: HomeFilter) => void;
  categories: Map<string, Category>;
  methods: Map<string, PaymentMethod>;
  onOpen: (tx: Transaction) => void;
  onSeeAll: () => void;
}) {
  const t = useT();
  const shown = rows.filter((tx) => filter === 'all' || (filter === 'income' ? tx.type === 'income' : tx.type !== 'income'));
  return (<>
    <div role="group" aria-label={t('home.filter')} className="chip-row" style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none' }}>
      {([['all', 'filter.all'], ['expense', 'filter.expenses'], ['income', 'filter.income']] as const).map(([k, label]) => (
        <button
          key={k}
          type="button"
          aria-pressed={filter === k}
          className="hit"
          onClick={() => onFilter(k)}
          style={{
            flex: 'none', height: 36, padding: '0 16px', borderRadius: 999, border: 'none', cursor: 'pointer', font: 'inherit', fontSize: 'var(--fs-15)',
            background: filter === k ? 'var(--text)' : 'var(--surface)', color: filter === k ? 'var(--paper)' : 'var(--text-muted)', fontWeight: filter === k ? 500 : 400,
          }}
        >
          {t(label)}
        </button>
      ))}
    </div>
    <section data-testid="home-recent" style={card}>
      <CardHead
        title={title}
        right={<button type="button" className="hit" data-tour="movimientos" onClick={onSeeAll} style={{ minHeight: 32, padding: 0, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-15)', cursor: 'pointer' }}>{t('home.seeAll')}</button>}
      />
      {shown.length === 0 && <p style={{ margin: 0, padding: '8px 0', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{emptyText ?? t('home.noMovementsYet')}</p>}
      {shown.map((tx, i) => {
        const cat = tx.categoryId ? categories.get(tx.categoryId) : undefined;
        const method = tx.paymentMethodId ? methods.get(tx.paymentMethodId) : undefined;
        const isIncome = tx.type === 'income';
        return (
          <button
            key={tx.id}
            type="button"
            onClick={() => onOpen(tx)}
            style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, width: '100%', padding: 0, border: 'none', background: 'none', color: 'var(--text)', font: 'inherit', textAlign: 'left', cursor: 'pointer', ...(i ? rowLine : {}) }}
          >
            <MovementAvatar concept={tx.concept} icon={cat?.icon ?? (isIncome ? 'salary' : 'other')} color={cat ? categoryColor(cat) : UNCATEGORIZED_COLOR} size={40} neutral />
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept}</span>
              <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {[isIncome && !cat ? t('home.incomeWord') : cat?.name, method?.name].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="figures" style={{ flex: 'none', fontSize: 'var(--fs-15)', fontWeight: 500, color: isIncome ? 'var(--positive-text)' : 'var(--text)' }}>
              {isIncome ? '+' : ''}{formatMoney(tx.amount)}
            </span>
          </button>
        );
      })}
    </section>
  </>);
}

/** Grafito's grouped card: Puedes gastar hoy, Falta pagar and Mis ahorros as three rows. */
export function GraphiteCard({ figure, toPay, toPayCount, savings, pockets, onToPay, onSavings }: {
  figure: React.ReactNode;
  toPay: number;
  toPayCount: number;
  savings: number;
  pockets: number;
  onToPay: () => void;
  onSavings: () => void;
}) {
  const t = useT();
  const navigate = useNavigate();
  const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, width: '100%', padding: '8px 0', border: 'none', background: 'none', color: 'var(--text)', font: 'inherit', textAlign: 'left', cursor: 'pointer' };
  const small = (text: string) => <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', flex: 'none' }}>{text}</span>;
  return (
    <section data-testid="home-graphite" style={{ ...card, padding: '4px 16px' }}>
      <div style={{ ...row, cursor: 'default' }}>
        <span aria-hidden style={tile}><IconWallet size={20} stroke={1.8} /></span>
        {figure}
        <button type="button" aria-label={t('home.summary')} onClick={() => navigate('/analisis')} style={{ flex: 'none', width: 44, height: 44, border: 'none', background: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
          <IconChevronRight size={16} stroke={2} aria-hidden />
        </button>
      </div>
      <button type="button" onClick={onToPay} style={{ ...row, ...rowLine }}>
        <span aria-hidden style={tile}><IconCalendar size={20} stroke={1.8} /></span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('home.toPayTitle')}</span>
          <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 500 }}>{formatMoney(toPay)}</span>
        </span>
        {small(fill(t(toPayCount === 1 ? 'home.onePayment' : 'home.nPayments'), { n: toPayCount }))}
      </button>
      <button type="button" data-testid="home-savings" onClick={onSavings} style={{ ...row, ...rowLine }}>
        <span aria-hidden style={tile}><IconPigMoney size={20} stroke={1.8} /></span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('home.mySavings')}</span>
          <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 500 }}>{formatMoney(savings)}</span>
        </span>
        {small(fill(t(pockets === 1 ? 'home.onePocket' : 'home.nPockets'), { n: pockets }))}
      </button>
    </section>
  );
}
