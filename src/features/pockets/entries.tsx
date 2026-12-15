/**
 * What Inicio and the + need from the pockets without loading the whole
 * "Mis ahorros" sheet (1.52.0: the first chunk was at its size limit).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { usePockets, useMoves } from '@/data/local/pockets';
import { useSavingsRows } from '@/data/local/allTransactions';
import { formatMoney } from '@/domain/money/format';
import { payDaysOf } from '@/domain/period/period';
import { savingsTotal } from '@/domain/savings/total';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { dateLabel, fill } from '@/lib/dateLabels';
import { EMPTY } from '@/lib/empty';
import { todayISO } from '@/lib/todayISO';
import { balanceOf, goalPercent, pocketBalances, type PocketBalances } from './balance';
import { goalPace } from './goalPace';
import { pocketColor, UNASSIGNED_COLOR, type SavingsPocket } from './types';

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

