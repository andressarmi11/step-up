import { useVisualViewport } from '@/app/useVisualViewport';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconChevronLeft, IconX } from '@tabler/icons-react';
import { useDialogo } from '@/components/ui/useDialogo';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { showToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { addMove, deletePocket, savePocket, useMoves, usePockets } from '@/data/local/pockets';
import { currencySymbol, formatMoney, groupTyped, parseMoney } from '@/domain/money/format';
import { isSavingsRow, savingsChange, savingsTotal } from '@/domain/savings/total';
import { SAVINGS_CATEGORY_ID, type Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { EMPTY } from '@/lib/empty';
import { haptic } from '@/lib/haptic';
import { nowISO, todayISO } from '@/lib/todayISO';
import { balanceOf, goalPercent, pocketBalances, type PocketBalances } from './balance';
import { POCKET_COLORS, pocketColor, UNASSIGNED_COLOR, type PocketColor, type SavingsPocket } from './types';

type Mode = 'in' | 'out' | 'move';
type View = { v: 'list' } | { v: 'form'; mode: Mode } | { v: 'edit'; pocket: SavingsPocket | null };

/** A pocket chip / bar entry: null id = Sin asignar. */
export interface PocketEntry { id: string | null; name: string; color: string; balance: number; pocket?: SavingsPocket }

/** Mis ahorros split by pocket, "Sin asignar" last. Shared by Inicio, this sheet and the +. */
export function usePocketEntries(): { entries: PocketEntry[]; balances: PocketBalances; total: number; pockets: SavingsPocket[] } {
  const t = useT();
  const today = todayISO();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const rows = useLiveQuery(() => db.transactions.filter(isSavingsRow).toArray(), []) ?? EMPTY;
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
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: 2 }}>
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
              flex: 'none', display: 'flex', alignItems: 'center', gap: 7, minHeight: 36, padding: '0 13px', borderRadius: 18,
              cursor: 'pointer', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', color: 'var(--text)',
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
  const rows = useLiveQuery(() => db.transactions.filter(isSavingsRow).toArray(), []) ?? EMPTY;
  const { entries, total } = usePocketEntries();
  const [view, setView] = useState<View>({ v: 'list' });
  const monthStart = `${today.slice(0, 8)}01`;
  const change = savingsChange(rows, monthStart, today, today);
  const dialogRef = useDialogo(onClose);
  // Sized to what's visible, so the button stays above the keyboard (audit C-4).
  const box = useVisualViewport();

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('home.mySavings')}
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, ...(box ? { top: box.top, height: box.height, bottom: 'auto' } : {}), background: 'color-mix(in srgb, black 40%, transparent)', display: 'flex',
        alignItems: 'flex-end', zIndex: 60, animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 560, margin: '0 auto', background: 'var(--surface)', borderRadius: '28px 28px 0 0',
          padding: '10px 20px calc(var(--safe-bottom) + 24px)', maxHeight: '88%', overflowY: 'auto',
          animation: 'slideUp var(--dur-med) var(--ease-spring-out)',
        }}
      >
        <div style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--handle)', margin: '0 auto 14px' }} />
        {view.v === 'list' && (
          <ListView
            entries={entries} total={total} change={change} onClose={onClose} planned={planned && planned.amount !== total ? planned : undefined}
            onMode={(mode) => setView({ v: 'form', mode })}
            onEdit={(pocket) => setView({ v: 'edit', pocket })}
          />
        )}
        {view.v === 'form' && <FormView key={view.mode} mode={view.mode} entries={entries} onDone={() => setView({ v: 'list' })} />}
        {view.v === 'edit' && <EditView pocket={view.pocket} entries={entries} onDone={() => setView({ v: 'list' })} />}
      </div>
    </div>
  );
}

function ListView({ entries, total, change, planned, onClose, onMode, onEdit }: {
  entries: PocketEntry[]; total: number; change: number; planned?: { amount: number; until: string }; onClose: () => void;
  onMode: (m: Mode) => void; onEdit: (p: SavingsPocket | null) => void;
}) {
  const t = useT();
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: 13, fontWeight: 400, color: 'var(--text-muted)' }}>{t('home.mySavings')}</h2>
        <button type="button" onClick={onClose} aria-label={t('action.close')} style={roundButton}>
          <IconX size={15} stroke={2} aria-hidden />
        </button>
      </div>
      <div className="figures" data-testid="pockets-total" style={{ fontSize: 36, fontWeight: 700, letterSpacing: '-0.03em', marginTop: 2 }}>
        {formatMoney(total)}
      </div>
      <div className="figures" style={{ fontSize: 13, fontWeight: 600, color: change >= 0 ? 'var(--positive-text)' : 'var(--danger-text)' }}>
        {fill(t('home.savedThisMonth'), { amount: `${change >= 0 ? '+' : '−'} ${formatMoney(Math.abs(change))}` })}
      </div>
      {planned && (
        <div className="figures" data-testid="pockets-planned" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
          {fill(t('pk.plannedBy'), { date: dateLabel(planned.until, t), amount: formatMoney(planned.amount) })}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: 8, margin: '16px 0' }}>
        <button type="button" onClick={() => onMode('in')} style={{ ...pill, border: 'none', background: 'var(--q10)', color: 'var(--on-accent)' }}>{t('move.setAside')}</button>
        <button type="button" onClick={() => onMode('out')} style={pill}>{t('move.takeOut')}</button>
        <button type="button" onClick={() => onMode('move')} style={pill}>{t('pk.move')}</button>
      </div>
      <PocketBar entries={entries} height={8} />
      <h3 style={{ margin: '18px 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}>{t('pk.list')}</h3>
      <div className="divided" style={{ background: 'var(--paper)', borderRadius: 18, overflow: 'hidden' }}>
        {entries.map((e) => {
          const pocket = e.pocket ?? null;
          const pct = goalPercent(e.balance, pocket?.goal);
          const meta = pocket?.goal
            ? fill(t('pk.goalLine'), { goal: formatMoney(pocket.goal), pct: String(pct) })
            : t(pocket ? 'pk.noGoal' : 'pk.unassignedHint');
          const body: ReactNode = (
            <>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: e.color, flex: 'none' }} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</span>
                {/* A pocket can fall below 0 when a saving it held is deleted later (audit D-7): said, not hidden. */}
                <span className="figures" style={{ fontSize: 15, fontWeight: 700, color: e.balance < 0 ? 'var(--danger-text)' : undefined }}>{formatMoney(e.balance)}</span>
              </span>
              {pocket?.goal ? (
                <span aria-hidden style={{ display: 'block', height: 5, borderRadius: 3, background: 'var(--surface-sunken)', margin: '8px 0 0 20px', overflow: 'hidden' }}>
                  <span style={{ display: 'block', width: `${pct}%`, height: '100%', background: e.color }} />
                </span>
              ) : null}
              <span style={{ display: 'block', fontSize: 12, color: e.balance < 0 ? 'var(--danger-text)' : 'var(--text-muted)', margin: '5px 0 0 20px' }}>
                {e.balance < 0 ? t('pk.negative') : meta}
              </span>
            </>
          );
          return pocket ? (
            <button key={e.id} type="button" data-testid="pocket-row" onClick={() => onEdit(pocket)} style={rowStyle}>{body}</button>
          ) : (
            <div key="none" data-testid="pocket-row" style={rowStyle}>{body}</div>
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
    </>
  );
}

/** The amount as typed text, centred by the $, grouped as you type (no suggested amounts). */
function AmountField({ value, onChange }: { value: string; onChange: (digits: string) => void }) {
  const t = useT();
  const shown = groupTyped(value);
  return (
    <label style={{ display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: 6, margin: '10px 0 16px' }}>
      <span style={{ fontSize: 30, fontWeight: 700, color: 'var(--text-faint)' }}>{currencySymbol()}</span>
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
          fontSize: 48, fontWeight: 700, letterSpacing: '-0.035em', color: value ? 'var(--text)' : 'var(--text-dim)',
        }}
      />
    </label>
  );
}

function BackHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const t = useT();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <button type="button" onClick={onBack} style={{ ...roundButton, width: 'auto', padding: '0 10px 0 4px', gap: 2, display: 'flex', fontSize: 13 }}>
        <IconChevronLeft size={16} stroke={2} aria-hidden />{t('pk.list')}
      </button>
      <h2 style={{ margin: 0, flex: 1, textAlign: 'center', fontSize: 16, fontWeight: 700, paddingRight: 70 }}>{title}</h2>
    </div>
  );
}

function FormView({ mode, entries, onDone }: { mode: Mode; entries: PocketEntry[]; onDone: () => void }) {
  const t = useT();
  const today = todayISO();
  const [digits, setDigits] = useState('');
  const firstWithMoney = entries.find((e) => e.balance > 0)?.id ?? null;
  const [from, setFrom] = useState<string | null>(mode === 'move' ? firstWithMoney : null);
  const [to, setTo] = useState<string | null>(() => entries.find((e) => e.id !== (mode === 'move' ? firstWithMoney : null))?.id ?? null);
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
      await addMove(from, to, amount, today);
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
    await localRepository.saveTransaction(tx);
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
        <span style={{ flex: 1, fontSize: 13, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{src.name}</span>
        <span className="figures" style={{ fontSize: 13, color: 'var(--text-faint)' }}>{money(src.balance)}</span>
        <span aria-hidden style={{ color: 'var(--text-faint)' }}>→</span>
        <b className="figures" style={{ fontSize: 14, color: mode === 'in' ? 'var(--positive-text)' : 'var(--danger-text)' }}>{money(Math.max(0, after))}</b>
      </div>
      <p style={{ margin: '8px 0 14px', fontSize: 12, textAlign: 'center', color: tooMuch ? 'var(--danger-text)' : 'var(--text-muted)' }}>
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
  const [color, setColor] = useState<PocketColor>(pocket?.color ?? POCKET_COLORS.find((c) => !pockets.some((p) => p.color === c)) ?? POCKET_COLORS[0]);
  const ok = name.trim().length > 0;

  async function save() {
    if (!ok) return;
    haptic('medium');
    await savePocket({ id: pocket?.id, name: name.trim().slice(0, 40), goal: parseMoney(goal) ?? undefined, color });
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
    await deletePocket(pocket.id);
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
                  width: 34, height: 34, borderRadius: 17, cursor: 'pointer', background: pocketColor(c),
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
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{label}</span>
      {children}
    </div>
  );
}

const roundButton: CSSProperties = {
  width: 30, height: 30, borderRadius: 15, border: 'none', cursor: 'pointer',
  background: 'var(--surface-sunken)', color: 'var(--text-muted)', display: 'grid', placeItems: 'center', alignItems: 'center',
};
const pill: CSSProperties = {
  height: 44, borderRadius: 14, cursor: 'pointer', fontWeight: 700, fontSize: 14,
  border: '1.5px solid var(--line)', background: 'transparent', color: 'var(--text)',
};
const mainButton: CSSProperties = { ...pill, width: '100%', height: 50, border: 'none', background: 'var(--q10)', color: 'var(--on-accent)' };
const rowStyle: CSSProperties = {
  display: 'block', width: '100%', textAlign: 'left', padding: '13px 14px', border: 'none', background: 'none', color: 'var(--text)', cursor: 'pointer',
};
const input: CSSProperties = {
  height: 44, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--text)', padding: '0 12px', fontSize: 16,
};
