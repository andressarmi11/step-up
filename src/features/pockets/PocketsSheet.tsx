import { Sheet } from '@/components/ui/Sheet';
import { SheetHeader } from '@/components/ui/SheetHeader';
import { runSafe } from '@/lib/runSafe';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconArrowsExchange, IconChevronLeft, IconMinus, IconPlus, IconReceipt } from '@tabler/icons-react';
import { IconTile } from '@/components/ui/IconTile';
import { monthName } from '@/components/ui/MonthNav';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { showToast } from '@/components/ui/Toast';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { addMove, deletePocket, savePocket, useMoves, usePockets } from '@/data/local/pockets';
import { currencySymbol, formatMoney, formatSigned, groupTyped, parseMoney } from '@/domain/money/format';
import { savingsChange, savingsTotal } from '@/domain/savings/total';
import { SAVINGS_CATEGORY_ID, type Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { EMPTY } from '@/lib/empty';
import { haptic } from '@/lib/haptic';
import { nowISO, todayISO } from '@/lib/todayISO';
import { balanceOf, goalPercent, pocketBalances, type PocketBalances } from './balance';
import { POCKET_COLORS, pocketColor, UNASSIGNED_COLOR, type PocketColor, type SavingsPocket } from './types';
import { useSavingsRows } from '@/data/local/allTransactions';
import { historyTotals, savingsHistory, type HistoryItem, type HistoryKind } from './history';
import { goalPace } from './goalPace';
import { payDaysOf } from '@/domain/period/period';
import type { TextKey } from '@/i18n/texts';

type Mode = 'in' | 'out' | 'move';
type View = { v: 'list' } | { v: 'form'; mode: Mode; from?: string | null; back?: string | null } | { v: 'edit'; pocket: SavingsPocket | null } | { v: 'pocket'; id: string | null };

/** A pocket chip / bar entry: null id = Sin asignar. */
export interface PocketEntry { id: string | null; name: string; color: string; balance: number; pocket?: SavingsPocket }

/** Mis ahorros split by pocket, "Sin asignar" last. Shared by Inicio, this sheet and the +. */
export function usePocketEntries(): { entries: PocketEntry[]; balances: PocketBalances; total: number; pockets: SavingsPocket[] } {
  const t = useT();
  const today = todayISO();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const rows = useSavingsRows() ?? EMPTY;
  const pockets = usePockets();
  const moves = useMoves();
  // "Lo que ya tenías" counts from the day it was entered, as on Inicio.
  const since = settings.savingsOpeningSince;
  const total = savingsTotal(rows, !since || since <= today ? settings.savingsOpening ?? 0 : 0, today);
  const balances = pocketBalances(pockets, rows, moves, total, today);
  const entries: PocketEntry[] = [
    ...pockets.map((p) => ({ id: p.id, name: p.name, color: pocketColor(p.color), balance: balanceOf(balances, p.id), pocket: p })),
    { id: null, name: t('pk.unassigned'), color: UNASSIGNED_COLOR, balance: balances.unassigned },
  ];
  return { entries, balances, total, pockets };
}

/**
 * The goal's second line (idea 6, 1.50.0): with a date, what to save per pay
 * to get there; without one, the old "Meta · llevas N %".
 */
export function useGoalLine(thisPay = false): (pocket: SavingsPocket | undefined, balance: number) => { line: string; pace: string | null; perPay: number | null } | null {
  const t = useT();
  const today = todayISO();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  return (pocket, balance) => goalLine(pocket, balance, today, settings, t, thisPay);
}

export function goalLine(
  pocket: SavingsPocket | undefined, balance: number, today: string,
  settings: Pick<typeof DEFAULT_SETTINGS, 'payDays' | 'payDayShift' | 'currency'>, t: (k: TextKey) => string, thisPay = false,
): { line: string; pace: string | null; perPay: number | null } | null {
  if (!pocket?.goal) return null;
  const pct = String(goalPercent(balance, pocket.goal));
  if (!pocket.targetDate) return { line: fill(t('pk.goalLine'), { goal: formatMoney(pocket.goal), pct }), pace: null, perPay: null };
  const year = pocket.targetDate.slice(0, 4);
  const date = `${dateLabel(pocket.targetDate, t)}${year !== today.slice(0, 4) ? ` ${year}` : ''}`;
  const line = fill(t('pk.goalBy'), { goal: formatMoney(pocket.goal), date, pct });
  const p = goalPace(pocket.goal, balance, pocket.targetDate, today, payDaysOf(settings), settings.currency, thisPay);
  if (p.kind === 'reached') return { line, pace: t('pk.reached'), perPay: null };
  if (p.kind === 'late') return { line, pace: fill(t('pk.late'), { amount: formatMoney(p.missing) }), perPay: null };
  return {
    line,
    pace: p.pays === 1 ? fill(t('pk.paceOne'), { amount: formatMoney(p.perPay) }) : fill(t('pk.pace'), { amount: formatMoney(p.perPay), n: String(p.pays) }),
    perPay: p.perPay,
  };
}

/** The colour bar: one segment per pocket, proportional, at least 2 % each. */
export function PocketBar({ entries, height }: { entries: PocketEntry[]; height: number }) {
  const t = useT();
  const sum = entries.reduce((s, e) => s + Math.max(0, e.balance), 0);
  return (
    <span role="img" aria-label={t('pk.split')} data-testid="pocket-bar" style={{ display: 'flex', gap: 2, height, borderRadius: height, overflow: 'hidden' }}>
      {entries.map((e) => (
        <span key={e.id ?? 'none'} style={{ flex: `${Math.max(2, sum ? (Math.max(0, e.balance) / sum) * 100 : 0)} 1 0`, background: e.color }} />
      ))}
    </span>
  );
}

/** One line of pocket chips with sideways scroll (BOLSILLOS.md §3, §4). */
export function PocketChips({ entries, value, onChange, label }: {
  entries: PocketEntry[]; value: string | null; onChange: (id: string | null) => void; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 8, overflowX: 'auto', overflowY: 'hidden', touchAction: 'pan-x', scrollbarWidth: 'none', paddingBottom: 2 }}>
      {entries.map((e) => {
        const on = e.id === value;
        return (
          <button
            key={e.id ?? 'none'}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(e.id)}
            style={{
              flex: 'none', display: 'flex', alignItems: 'center', gap: 7, minHeight: 36, padding: '0 13px', borderRadius: 999,
              cursor: 'pointer', fontSize: 'var(--fs-13)', fontWeight: 600, whiteSpace: 'nowrap', color: 'var(--text)',
              border: `1.5px solid ${on ? 'var(--q10)' : 'var(--line)'}`,
              background: on ? 'color-mix(in srgb, var(--q10) 14%, var(--surface))' : 'transparent',
            }}
          >
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: e.color }} />
            {e.name}
          </button>
        );
      })}
    </div>
  );
}

/**
 * "Mis ahorros" (BOLSILLOS.md §3): the pockets, Ingresar / Sacar / Mover and
 * create / edit, all inside this one sheet. Sacar only lowers Mis ahorros
 * (Root's rule, Índigo); Mover changes neither the total nor the available.
 */
/**
 * `planned`: what Inicio's card shows when the shown month still has savings
 * to come (it counts up to the month's end, this sheet up to today). Said
 * here too, or tapping the card opened a different number (audit D-6).
 */
export function PocketsSheet({ onClose, planned }: { onClose: () => void; planned?: { amount: number; until: string } }) {
  const t = useT();
  const today = todayISO();
  const rows = useSavingsRows() ?? EMPTY;
  const { entries, total } = usePocketEntries();
  const [view, setView] = useState<View>({ v: 'list' });
  const monthStart = `${today.slice(0, 8)}01`;
  const change = savingsChange(rows, monthStart, today, today);

  return (
    <Sheet label={t('home.mySavings')} onClose={onClose} maxHeight="88%">
        {view.v === 'list' && (
          <ListView
            entries={entries} total={total} change={change} onClose={onClose} planned={planned && planned.amount !== total ? planned : undefined}
            onMode={(mode) => setView({ v: 'form', mode })}
            onEdit={(pocket) => setView({ v: 'edit', pocket })}
            onOpen={(id) => setView({ v: 'pocket', id })}
          />
        )}
        {view.v === 'pocket' && (
          <PocketView
            entry={entries.find((e) => e.id === view.id) ?? entries[entries.length - 1]!}
            onBack={() => setView({ v: 'list' })}
            onEdit={(pocket) => setView({ v: 'edit', pocket })}
            onMode={(mode) => setView({ v: 'form', mode, from: view.id, back: view.id })}
          />
        )}
        {view.v === 'form' && (
          <FormView
            key={view.mode} mode={view.mode} entries={entries} initialFrom={view.from}
            onDone={() => setView(view.back !== undefined ? { v: 'pocket', id: view.back } : { v: 'list' })}
          />
        )}
        {view.v === 'edit' && <EditView pocket={view.pocket} entries={entries} onDone={() => setView({ v: 'list' })} />}
    </Sheet>
  );
}

function ListView({ entries, total, change, planned, onClose, onMode, onEdit, onOpen }: {
  entries: PocketEntry[]; total: number; change: number; planned?: { amount: number; until: string }; onClose: () => void;
  onMode: (m: Mode) => void; onEdit: (p: SavingsPocket | null) => void; onOpen: (id: string | null) => void;
}) {
  const t = useT();
  const goalOf = useGoalLine();
  return (
    <>
      <SheetHeader title={t('home.mySavings')} onClose={onClose} />
      <div className="figures" data-testid="pockets-total" style={{ fontSize: 'var(--fs-34)', fontWeight: 600, letterSpacing: '-0.03em', marginTop: 2 }}>
        {formatMoney(total)}
      </div>
      <div className="figures" style={{ fontSize: 'var(--fs-13)', fontWeight: 600, color: change >= 0 ? 'var(--positive-text)' : 'var(--danger-text)' }}>
        {fill(t('home.savedThisMonth'), { amount: formatSigned(change, change >= 0 ? 1 : -1) })}
      </div>
      {planned && (
        <div className="figures" data-testid="pockets-planned" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 2 }}>
          {fill(t('pk.plannedBy'), { date: dateLabel(planned.until, t), amount: formatMoney(planned.amount) })}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: 8, margin: '16px 0' }}>
        <button type="button" onClick={() => onMode('in')} style={{ ...pill, border: 'none', background: 'var(--action)', color: 'var(--on-action)' }}>{t('move.setAside')}</button>
        <button type="button" onClick={() => onMode('out')} style={pill}>{t('move.takeOut')}</button>
        <button type="button" onClick={() => onMode('move')} style={pill}>{t('pk.move')}</button>
      </div>
      {/* With no pockets it was one grey bar that said nothing (design review 2026-11-10). */}
      {entries.length > 1 && <PocketBar entries={entries} height={8} />}
      <h3 style={{ margin: '18px 0 8px', fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--text-muted)' }}>{t('pk.list')}</h3>
      <div className="divided" style={{ background: 'var(--paper)', borderRadius: 20, overflow: 'hidden' }}>
        {entries.map((e) => {
          const pocket = e.pocket ?? null;
          const pct = goalPercent(e.balance, pocket?.goal);
          const g = goalOf(pocket ?? undefined, e.balance);
          const meta = g ? g.line : t(pocket ? 'pk.noGoal' : 'pk.unassignedHint');
          const body: ReactNode = (
            <>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: e.color, flex: 'none' }} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-15)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</span>
                {/* A pocket can fall below 0 when a saving it held is deleted later (audit D-7): said, not hidden. */}
                <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 600, color: e.balance < 0 ? 'var(--danger-text)' : undefined }}>{formatMoney(e.balance)}</span>
              </span>
              {pocket?.goal ? (
                <span aria-hidden style={{ display: 'block', height: 5, borderRadius: 3, background: 'var(--surface-sunken)', margin: '8px 0 0 20px', overflow: 'hidden' }}>
                  <span style={{ display: 'block', width: `${pct}%`, height: '100%', background: e.color }} />
                </span>
              ) : null}
              <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: e.balance < 0 ? 'var(--danger-text)' : 'var(--text-muted)', margin: '5px 0 0 20px' }}>
                {e.balance < 0 ? t('pk.negative') : meta}
              </span>
              {g?.pace && e.balance >= 0 && (
                <span data-testid="pocket-pace" className="figures" style={{ display: 'block', fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text)', margin: '2px 0 0 20px' }}>{g.pace}</span>
              )}
            </>
          );
          return (
            <button key={e.id ?? 'none'} type="button" data-testid="pocket-row" onClick={() => onOpen(e.id)} style={rowStyle}>{body}</button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => onEdit(null)}
        style={{ ...pill, width: '100%', marginTop: 12, border: '1.5px dashed var(--line-strong)', background: 'none', color: 'var(--q10-text)' }}
      >
        {t('pk.new')}
      </button>
      <History entries={entries} />
    </>
  );
}

/** One pocket (or Sin asignar): its balance, goal, actions and its own movements. */
function PocketView({ entry, onBack, onEdit, onMode }: {
  entry: PocketEntry; onBack: () => void; onEdit: (p: SavingsPocket) => void; onMode: (m: Mode) => void;
}) {
  const t = useT();
  const pocket = entry.pocket;
  const pct = goalPercent(entry.balance, pocket?.goal);
  const g = useGoalLine()(pocket, entry.balance);
  return (
    <div data-testid="pocket-view">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button type="button" onClick={onBack} style={{ ...roundButton, width: 'auto', padding: '0 10px 0 4px', gap: 2, display: 'flex', fontSize: 'var(--fs-13)' }}>
          <IconChevronLeft size={16} stroke={2} aria-hidden />{t('pk.list')}
        </button>
        {pocket && (
          <button type="button" onClick={() => onEdit(pocket)} style={{ ...roundButton, width: 'auto', padding: '0 12px', fontSize: 'var(--fs-13)', color: 'var(--q10-text)', fontWeight: 600 }}>
            {t('action.edit')}
          </button>
        )}
      </div>
      <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '14px 0 0', fontSize: 'var(--fs-15)', fontWeight: 600 }}>
        <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: entry.color }} />{entry.name}
      </h2>
      <div className="figures" data-testid="pocket-balance" style={{ fontSize: 'var(--fs-34)', fontWeight: 600, letterSpacing: '-0.03em', marginTop: 2, color: entry.balance < 0 ? 'var(--danger-text)' : undefined }}>
        {formatMoney(entry.balance)}
      </div>
      {pocket?.goal ? (
        <>
          <span aria-hidden style={{ display: 'block', height: 6, borderRadius: 3, background: 'var(--surface-sunken)', marginTop: 8, overflow: 'hidden' }}>
            <span style={{ display: 'block', width: `${pct}%`, height: '100%', background: entry.color }} />
          </span>
          <div style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 5 }}>{g?.line}</div>
          {g?.pace && <div data-testid="pocket-pace" className="figures" style={{ fontSize: 'var(--fs-13)', fontWeight: 600, marginTop: 2 }}>{g.pace}</div>}
        </>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: 8, margin: '16px 0 4px' }}>
        <button type="button" onClick={() => onMode('in')} style={{ ...pill, border: 'none', background: 'var(--action)', color: 'var(--on-action)' }}>{t('move.setAside')}</button>
        <button type="button" onClick={() => onMode('out')} style={pill}>{t('move.takeOut')}</button>
        <button type="button" onClick={() => onMode('move')} style={pill}>{t('pk.move')}</button>
      </div>
      <History entries={[]} focus={entry.id} />
    </div>
  );
}

const KINDS: { k: HistoryKind | 'all'; label: 'pk.histAll' | 'pk.histIn' | 'pk.histOut' | 'pk.histMove' }[] = [
  { k: 'all', label: 'pk.histAll' }, { k: 'in', label: 'pk.histIn' }, { k: 'out', label: 'pk.histOut' }, { k: 'move', label: 'pk.histMove' },
];

/**
 * The movements of Mis ahorros (no `focus`: all of them, with a filter) or
 * of one pocket (`focus`), grouped by month, newest first.
 */
function History({ entries, focus }: { entries: PocketEntry[]; focus?: string | null }) {
  const t = useT();
  const today = todayISO();
  const rows = useSavingsRows() ?? EMPTY;
  const moves = useMoves();
  const pockets = usePockets();
  const [kind, setKind] = useState<HistoryKind | 'all'>('all');
  const [shown, setShown] = useState(30);
  const all = savingsHistory(rows, moves, today, focus);
  const items = focus !== undefined || kind === 'all' ? all : all.filter((i) => i.kind === kind || (kind === 'out' && i.kind === 'paid'));
  const name = (id: string | null | undefined) =>
    id ? (entries.find((e) => e.id === id)?.name ?? pockets.find((p) => p.id === id)?.name ?? t('pk.unassigned')) : t('pk.unassigned');
  const totals = focus !== undefined ? historyTotals(all) : null;

  const title = (i: HistoryItem) => {
    if (i.kind === 'move') {
      if (focus !== undefined) return fill(t(i.sign > 0 ? 'pk.rowMoveIn' : 'pk.rowMoveOut'), { pocket: name(i.sign > 0 ? i.pocketId : i.toPocketId) });
      return fill(t('pk.rowMove'), { from: name(i.pocketId), to: name(i.toPocketId) });
    }
    if (i.kind === 'paid') return fill(t('pk.rowPaid'), { pocket: name(i.pocketId), concept: i.concept ?? '' });
    return fill(t(i.kind === 'in' ? 'pk.rowIn' : 'pk.rowOut'), { pocket: name(i.pocketId) });
  };

  const groups: { month: string; items: HistoryItem[] }[] = [];
  for (const i of items.slice(0, shown)) {
    const month = i.date.slice(0, 7);
    if (groups[groups.length - 1]?.month !== month) groups.push({ month, items: [] });
    groups[groups.length - 1]!.items.push(i);
  }

  return (
    <section data-testid="savings-history" aria-label={t('pk.history')}>
      <h3 style={{ margin: '22px 0 8px', fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--text-muted)' }}>{t('pk.history')}</h3>
      {totals && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <span style={{ ...totalBox }}><b className="figures" style={{ color: 'var(--positive-text)' }}>{formatMoney(totals.in)}</b><span>{t('pk.totIn')}</span></span>
          <span style={{ ...totalBox }}><b className="figures" style={{ color: 'var(--danger-text)' }}>{formatMoney(totals.out)}</b><span>{t('pk.totOut')}</span></span>
        </div>
      )}
      {focus === undefined && (
        <div role="radiogroup" aria-label={t('pk.history')} style={{ display: 'flex', background: 'var(--surface-sunken)', borderRadius: 10, padding: 3, marginBottom: 10 }}>
          {KINDS.map(({ k, label }) => (
            <button
              key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
              style={{ flex: 1, minHeight: 32, border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 'var(--fs-13)', color: 'var(--text)', background: kind === k ? 'var(--paper)' : 'transparent', fontWeight: kind === k ? 600 : 400 }}
            >
              {t(label)}
            </button>
          ))}
        </div>
      )}
      {groups.length === 0 && <p style={{ margin: '8px 0', fontSize: 'var(--fs-13)', color: 'var(--text-faint)', textAlign: 'center' }}>{t('pk.histEmpty')}</p>}
      {groups.map((g) => (
        <div key={g.month}>
          <div style={{ margin: '10px 4px 6px', fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-faint)' }}>
            {monthName(Number(g.month.slice(5, 7)))} {g.month.slice(0, 4)}
          </div>
          <div className="divided" style={{ background: 'var(--paper)', borderRadius: 14, overflow: 'hidden' }}>
            {g.items.map((i) => {
              const tint = i.kind === 'move' ? 'var(--q10)' : i.kind === 'in' ? 'var(--positive)' : i.kind === 'paid' ? 'var(--text-muted)' : 'var(--danger)';
              const Icon = i.kind === 'move' ? IconArrowsExchange : i.kind === 'in' ? IconPlus : i.kind === 'paid' ? IconReceipt : IconMinus;
              return (
                <div key={i.key} data-testid="history-row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px' }}>
                  <IconTile tint={tint}><Icon size={17} stroke={2} /></IconTile>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 'var(--fs-15)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title(i)}</span>
                    <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{dateLabel(i.date, t)}</span>
                  </span>
                  <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 600, whiteSpace: 'nowrap', color: i.sign > 0 ? 'var(--positive-text)' : i.sign < 0 ? 'var(--danger-text)' : 'var(--text)' }}>
                    {i.sign > 0 ? '+' : i.sign < 0 ? '−' : ''}{formatMoney(i.amount)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {items.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + 30)} style={{ ...pill, width: '100%', marginTop: 10, background: 'none', color: 'var(--q10-text)' }}>
          {t('action.seeMore')}
        </button>
      )}
    </section>
  );
}

/** The amount as typed text, centred by the $, grouped as you type (no suggested amounts). */
function AmountField({ value, onChange }: { value: string; onChange: (digits: string) => void }) {
  const t = useT();
  const shown = groupTyped(value);
  return (
    <label style={{ display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: 6, margin: '10px 0 16px' }}>
      <span style={{ fontSize: 'var(--fs-34)', fontWeight: 600, color: 'var(--text-faint)' }}>{currencySymbol()}</span>
      <input
        value={shown}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12))}
        placeholder="0"
        inputMode="numeric"
        autoFocus
        aria-label={t('form.amount')}
        className="figures"
        style={{
          width: `${Math.max(1, shown.length) + 0.6}ch`, maxWidth: '80%', border: 'none', background: 'none', outline: 'none', padding: 0,
          fontSize: 48, fontWeight: 600, letterSpacing: '-0.035em', color: value ? 'var(--text)' : 'var(--text-dim)',
        }}
      />
    </label>
  );
}

function BackHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const t = useT();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <button type="button" onClick={onBack} style={{ ...roundButton, width: 'auto', padding: '0 10px 0 4px', gap: 2, display: 'flex', fontSize: 'var(--fs-13)' }}>
        <IconChevronLeft size={16} stroke={2} aria-hidden />{t('pk.list')}
      </button>
      <h2 style={{ margin: 0, flex: 1, textAlign: 'center', fontSize: 'var(--fs-17)', fontWeight: 600, paddingRight: 70 }}>{title}</h2>
    </div>
  );
}

function FormView({ mode, entries, onDone, initialFrom }: { mode: Mode; entries: PocketEntry[]; onDone: () => void; initialFrom?: string | null }) {
  const t = useT();
  const today = todayISO();
  const [digits, setDigits] = useState('');
  const firstWithMoney = entries.find((e) => e.balance > 0)?.id ?? null;
  const start = initialFrom !== undefined ? initialFrom : mode === 'move' ? firstWithMoney : null;
  const [from, setFrom] = useState<string | null>(start);
  const [to, setTo] = useState<string | null>(() => entries.find((e) => e.id !== start)?.id ?? null);
  const amount = parseMoney(digits) ?? 0;
  const src = entries.find((e) => e.id === from) ?? entries[entries.length - 1]!;
  const dst = entries.find((e) => e.id === to) ?? entries[entries.length - 1]!;
  const tooMuch = mode !== 'in' && amount > src.balance;
  const same = mode === 'move' && from === to;
  const bad = amount <= 0 || tooMuch || same;
  const after = mode === 'in' ? src.balance + amount : src.balance - amount;
  const money = (n: number) => formatMoney(n);
  const label = mode === 'in' ? 'pk.saveIn' : mode === 'out' ? 'move.takeOutAmount' : 'pk.saveMove';

  function pickFrom(id: string | null) {
    setFrom(id);
    if (mode === 'move' && id === to) setTo(entries.find((e) => e.id !== id)?.id ?? null);
  }

  async function save() {
    if (bad) return;
    if (mode === 'move') {
      haptic('medium');
      if (!(await runSafe(() => addMove(from, to, amount, today).then(() => true)))) return;
      showToast(fill(t('pk.toastMove'), { amount: money(amount), pocket: dst.name }));
      onDone();
      return;
    }
    // Sacar moves money out of Mis ahorros: asked first, like the + (DIALOGOS.md 1b).
    if (mode === 'out') {
      const ok = await confirmAction({
        tone: 'q10',
        title: fill(t('cf.takeOutTitle'), { amount: money(amount) }),
        body: t('cf.takeOutBody'),
        rows: [{ label: src.name, value: `${money(src.balance)} → ${money(after)}`, tone: 'neg' }],
        confirmLabel: fill(t('move.takeOutAmount'), { amount: money(amount) }).trim(),
      });
      if (!ok) return;
    }
    haptic('medium');
    const now = nowISO();
    const tx: Transaction = {
      id: crypto.randomUUID(), type: 'expense', concept: t(mode === 'in' ? 'move.conceptIn' : 'move.conceptOut'), amount, date: today,
      categoryId: SAVINGS_CATEGORY_ID, paymentMethodId: null, status: 'paid', quincenaKey: null,
      ...(mode === 'out' ? { savingsOut: true } : {}),
      ...(from ? { pocketId: from } : {}),
      createdAt: now, updatedAt: now,
    };
    if (!(await runSafe(() => localRepository.saveTransaction(tx).then(() => true)))) return;
    showToast(fill(t(mode === 'in' ? 'pk.toastIn' : 'pk.toastOut'), { amount: money(amount), pocket: src.name }));
    onDone();
  }

  return (
    <>
      <BackHeader title={t(mode === 'in' ? 'pk.titleIn' : mode === 'out' ? 'pk.titleOut' : 'pk.titleMove')} onBack={onDone} />
      <AmountField value={digits} onChange={setDigits} />
      <Field label={t(mode === 'move' ? 'pk.from' : 'pk.pocket')}>
        <PocketChips entries={entries} value={from} onChange={pickFrom} label={t(mode === 'move' ? 'pk.from' : 'pk.pocket')} />
      </Field>
      {mode === 'move' && (
        <Field label={t('pk.to')}>
          <PocketChips entries={entries.filter((e) => e.id !== from)} value={to} onChange={setTo} label={t('pk.to')} />
        </Field>
      )}
      <div data-testid="pocket-preview" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', borderRadius: 14, background: 'color-mix(in srgb, var(--q10) 9%, var(--paper))', marginTop: 4 }}>
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: src.color }} />
        <span style={{ flex: 1, fontSize: 'var(--fs-13)', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{src.name}</span>
        <span className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-faint)' }}>{money(src.balance)}</span>
        <span aria-hidden style={{ color: 'var(--text-faint)' }}>→</span>
        <b className="figures" style={{ fontSize: 'var(--fs-15)', color: mode === 'in' ? 'var(--positive-text)' : 'var(--danger-text)' }}>{money(Math.max(0, after))}</b>
      </div>
      <p style={{ margin: '8px 0 14px', fontSize: 'var(--fs-12)', textAlign: 'center', color: tooMuch ? 'var(--danger-text)' : 'var(--text-muted)' }}>
        {tooMuch
          ? fill(t('pk.notEnough'), { pocket: src.name, amount: money(src.balance) })
          : t(mode === 'in' ? 'pk.noteIn' : mode === 'out' ? 'pk.noteOut' : 'pk.noteMove')}
      </p>
      <button type="button" disabled={bad} onClick={() => void save()} style={{ ...mainButton, opacity: bad ? 0.4 : 1 }}>
        {fill(t(label), { amount: amount ? money(amount) : '' }).trim()}
      </button>
    </>
  );
}

function EditView({ pocket, entries, onDone }: { pocket: SavingsPocket | null; entries: PocketEntry[]; onDone: () => void }) {
  const t = useT();
  const pockets = usePockets();
  const [name, setName] = useState(pocket?.name ?? '');
  const [goal, setGoal] = useState(pocket?.goal ? String(pocket.goal) : '');
  const [target, setTarget] = useState(pocket?.targetDate ?? '');
  const [color, setColor] = useState<PocketColor>(pocket?.color ?? POCKET_COLORS.find((c) => !pockets.some((p) => p.color === c)) ?? POCKET_COLORS[0]);
  const ok = name.trim().length > 0;

  async function save() {
    if (!ok) return;
    haptic('medium');
    if (!(await runSafe(() => savePocket({ id: pocket?.id, name: name.trim().slice(0, 40), goal: parseMoney(goal) ?? undefined, targetDate: target || undefined, color }).then(() => true)))) return;
    showToast(t(pocket ? 'pk.updated' : 'pk.created'));
    onDone();
  }

  async function remove() {
    if (!pocket) return;
    const balance = entries.find((e) => e.id === pocket.id)?.balance ?? 0;
    const yes = await confirmAction({
      title: fill(t('pk.deleteTitle'), { name: pocket.name }),
      body: t('pk.deleteBody'),
      rows: [{ label: t('pk.toUnassigned'), value: formatMoney(balance) }],
      confirmLabel: t('pk.delete'),
    });
    if (!yes) return;
    if (!(await runSafe(() => deletePocket(pocket.id).then(() => true)))) return;
    showToast(t('pk.deleted'));
    onDone();
  }

  return (
    <>
      <BackHeader title={t(pocket ? 'pk.editTitle' : 'pk.newTitle')} onBack={onDone} />
      <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
        <Field label={t('pk.name')}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('pk.namePh')} aria-label={t('pk.name')} maxLength={40} style={input} />
        </Field>
        <Field label={t('pk.goal')}>
          <input
            value={groupTyped(goal)}
            onChange={(e) => setGoal(e.target.value.replace(/\D/g, '').slice(0, 12))}
            placeholder="3.000.000"
            inputMode="numeric"
            aria-label={t('pk.goal')}
            className="figures"
            style={input}
          />
        </Field>
        {/* A date only with a goal (idea 6): the phone's own date picker. */}
        {parseMoney(goal) ? (
          <Field label={t('pk.date')}>
            <input
              type="date"
              value={target}
              min={todayISO()}
              onChange={(e) => setTarget(e.target.value)}
              aria-label={t('pk.date')}
              data-testid="pocket-date"
              style={{ ...input, width: '100%', boxSizing: 'border-box', minWidth: 0 }}
            />
            {target && (
              <button type="button" onClick={() => setTarget('')} style={{ ...pill, border: 'none', background: 'none', color: 'var(--q10-text)', justifySelf: 'start', padding: '0 4px' }}>
                {t('pk.dateClear')}
              </button>
            )}
          </Field>
        ) : null}
        <Field label={t('pk.color')}>
          <div role="radiogroup" aria-label={t('pk.color')} style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {POCKET_COLORS.map((c, i) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={fill(t('pk.colorN'), { n: String(i + 1) })}
                onClick={() => setColor(c)}
                style={{
                  width: 34, height: 34, borderRadius: 999, cursor: 'pointer', background: pocketColor(c),
                  border: '3px solid var(--surface)', boxShadow: `0 0 0 2px ${color === c ? 'var(--text)' : 'transparent'}`,
                }}
              />
            ))}
          </div>
        </Field>
        <button type="button" disabled={!ok} onClick={() => void save()} style={{ ...mainButton, opacity: ok ? 1 : 0.4 }}>
          {t(pocket ? 'action.save' : 'pk.create')}
        </button>
        {pocket && (
          <button type="button" onClick={() => void remove()} style={{ ...pill, border: 'none', background: 'none', color: 'var(--danger-text)' }}>
            {t('pk.delete')}
          </button>
        )}
      </div>
    </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'grid', gap: 6, marginBottom: 10 }}>
      <span style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-muted)' }}>{label}</span>
      {children}
    </div>
  );
}

// 30 px to the eye, 44 px to the finger (audit C-7): a clear border.
const roundButton: CSSProperties = {
  width: 44, height: 44, borderRadius: 999, border: '7px solid transparent', backgroundClip: 'padding-box', boxSizing: 'border-box', margin: -7, cursor: 'pointer',
  background: 'var(--surface-sunken)', color: 'var(--text-muted)', display: 'grid', placeItems: 'center', alignItems: 'center',
};
const pill: CSSProperties = {
  height: 44, borderRadius: 14, cursor: 'pointer', fontWeight: 600, fontSize: 'var(--fs-15)',
  border: '1.5px solid var(--line)', background: 'transparent', color: 'var(--text)',
};
const mainButton: CSSProperties = { ...pill, width: '100%', height: 50, border: 'none', background: 'var(--action)', color: 'var(--on-action)' };
const rowStyle: CSSProperties = {
  display: 'block', width: '100%', textAlign: 'left', padding: '13px 14px', border: 'none', background: 'none', color: 'var(--text)', cursor: 'pointer',
};
const input: CSSProperties = {
  height: 44, borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--text)', padding: '0 12px', fontSize: 'var(--fs-17)',
};
const totalBox: CSSProperties = {
  flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '10px 8px', borderRadius: 14,
  background: 'var(--paper)', fontSize: 'var(--fs-12)', color: 'var(--text-muted)',
};
