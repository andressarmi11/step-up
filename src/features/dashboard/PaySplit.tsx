import { useEffect, useRef, useState } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { showToast } from '@/components/ui/Toast';
import { localRepository } from '@/data/local/localRepository';
import { usePocketEntries } from '@/features/pockets/PocketsSheet';
import { formatMoney, groupTyped } from '@/domain/money/format';
import type { Outstanding } from '@/domain/totals/outstanding';
import { balanceAmount, SAVINGS_CATEGORY_ID, type Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { nowISO, todayISO } from '@/lib/todayISO';
import { runSafe } from '@/lib/runSafe';

/**
 * "Llegó tu pago" (novedades-producto plan, 1.4.0). When the salary (or the
 * prima) is received, Inicio offers to split it: what already has an owner
 * (what's still to pay this period), what goes to each savings pocket, and
 * what's left free. "Repartir" writes the savings in one go, with Deshacer.
 * The shares are remembered on this device for the next pay.
 */

const DONE_KEY = 'stepup.paySplit.done';
/** "Ahora no" hides a pay for that day only (audit C-7): id → the day. */
const SNOOZE_KEY = 'stepup.paySplit.snoozed';
const TEMPLATE_KEY = 'stepup.paySplit.template';
const NO_POCKET = 'none';

function readDone(): string[] {
  try { return JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') as string[]; } catch { return []; }
}

function readSnoozed(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? '{}') as Record<string, string>; } catch { return {}; }
}

/** The pays this device split, declined, or put off until tomorrow. */
export function readHandledPays(): Set<string> {
  const today = todayISO();
  const snoozed = Object.entries(readSnoozed()).filter(([, day]) => day === today).map(([id]) => id);
  return new Set([...readDone(), ...snoozed]);
}

/** "Ahora no": back tomorrow, while it's still within its days. */
function snooze(id: string): void {
  const today = todayISO();
  const kept = Object.fromEntries(Object.entries(readSnoozed()).filter(([, day]) => day === today));
  try { localStorage.setItem(SNOOZE_KEY, JSON.stringify({ ...kept, [id]: today })); } catch { /* shows again */ }
  window.dispatchEvent(new Event(CHANGED));
}

function setHandled(id: string, on: boolean): void {
  const ids = readDone().filter((x) => x !== id);
  if (on) ids.push(id);
  try { localStorage.setItem(DONE_KEY, JSON.stringify(ids.slice(-50))); } catch { /* private mode: it may be offered again */ }
  window.dispatchEvent(new Event(CHANGED));
}

/** Fired when a pay is marked handled or un-marked (Deshacer). */
export const CHANGED = 'stepup:pay-split';

/** Share of the pay that went to each pocket last time ('none' = Sin asignar). */
function readTemplate(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(TEMPLATE_KEY) ?? '{}') as Record<string, number>; } catch { return {}; }
}

/** Last time's share of this pay, rounded to the thousand in pesos. */
function suggested(share: number | undefined, pay: number, currency: string): string {
  if (!share || share <= 0) return '';
  const raw = share * pay;
  const n = currency === 'COP' ? Math.round(raw / 1000) * 1000 : Math.round(raw);
  return n > 0 ? String(n) : '';
}

export function PayStrip({ pay, onOpen }: { pay: Transaction; onOpen: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      data-testid="pay-strip"
      onClick={onOpen}
      style={{
        width: '100%', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px',
        borderRadius: 16, background: 'color-mix(in srgb, var(--positive) 8%, var(--surface))',
        border: '1px solid color-mix(in srgb, var(--positive) 26%, var(--line))', cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
      }}
    >
      <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--positive)', flex: 'none' }} />
      <span className="figures" style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
        {fill(t('pay.strip'), { amount: formatMoney(pay.amount) })}
      </span>
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--q10-text)' }}>{t('pay.split')} ›</span>
    </button>
  );
}

export function PaySplitSheet({ pay, period, periodWord, periodColor, owned, remainder, days, currency, onClose }: {
  pay: Transaction;
  /** "Quincena del 25" */
  period: string;
  /** "la quincena" / "el mes" (audit C-3). */
  periodWord: string;
  periodColor: string;
  /** What's still to pay in this period. */
  owned: Outstanding;
  /** The period's remainder (balance.ts), pending expenses already out. */
  remainder: number;
  /** Days left in the period, today included. */
  days: number;
  currency: string;
  onClose: () => void;
}) {
  const t = useT();
  const { entries } = usePocketEntries();
  const onlyUnassigned = entries.length === 1;
  // Last time's shares fill each pocket in until it's typed over. Pockets
  // arrive after the first render, so the suggestion is read per row.
  const [template] = useState(readTemplate);
  const [typed, setTyped] = useState<Record<string, string>>({});
  // One write per tap: a second tap while saving wrote every row twice (audit C-2).
  const [busy, setBusy] = useState(false);
  // Runs after the sheet put focus on its first control (child effects first).
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titleRef.current?.focus(); }, []);
  const valueOf = (key: string) => typed[key] ?? suggested(template[key], pay.amount, currency);
  const amounts = Object.fromEntries(entries.map((e) => [e.id ?? NO_POCKET, valueOf(e.id ?? NO_POCKET)]));
  const toSave = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
  const free = remainder - toSave;
  const tooMuch = toSave > Math.max(0, remainder);
  const ownedRows = [...owned.pending, ...owned.scheduled, ...owned.onCard];
  // "Y N más" opens the whole list in place.
  const [allOwned, setAllOwned] = useState(false);
  const shownOwned = allOwned ? ownedRows : ownedRows.slice(0, 4);

  function close(handled: boolean) {
    if (handled) setHandled(pay.id, true);
    onClose();
  }

  async function split() {
    if (toSave <= 0 || tooMuch || busy) return;
    setBusy(true);
    try { await write(); } finally { setBusy(false); }
  }

  async function write() {
    haptic('medium');
    const now = nowISO();
    const today = todayISO();
    const rows: Transaction[] = entries.flatMap((e) => {
      const amount = Number(amounts[e.id ?? NO_POCKET]) || 0;
      if (amount <= 0) return [];
      return [{
        id: crypto.randomUUID(), type: 'expense', concept: t('pay.concept'), amount, date: today,
        categoryId: SAVINGS_CATEGORY_ID, paymentMethodId: null, status: 'paid', quincenaKey: null,
        ...(e.id ? { pocketId: e.id } : {}),
        createdAt: now, updatedAt: now,
      } satisfies Transaction];
    });
    const saved = await runSafe(async () => {
      for (const row of rows) await localRepository.saveTransaction(row);
      return true;
    });
    if (!saved) return;
    const previous = (() => { try { return localStorage.getItem(TEMPLATE_KEY); } catch { return null; } })();
    const template: Record<string, number> = {};
    for (const e of entries) {
      const amount = Number(amounts[e.id ?? NO_POCKET]) || 0;
      if (amount > 0) template[e.id ?? NO_POCKET] = amount / pay.amount;
    }
    try { localStorage.setItem(TEMPLATE_KEY, JSON.stringify(template)); } catch { /* next time starts empty */ }
    showToast(fill(t('pay.toast'), { amount: formatMoney(toSave) }), () => {
      void (async () => {
        const undone = await runSafe(async () => {
          for (const row of rows) await localRepository.deleteTransaction(row.id);
          return true;
        });
        if (!undone) return;
        // Back to last time's shares, not the ones just undone (audit C-13).
        try {
          if (previous === null) localStorage.removeItem(TEMPLATE_KEY);
          else localStorage.setItem(TEMPLATE_KEY, previous);
        } catch { /* keeps the new shares */ }
        setHandled(pay.id, false);
      })();
    });
    close(true);
  }

  return (
    <Sheet label={t('pay.dialog')} onClose={() => close(false)} maxHeight="92%">
      <span style={{
        display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 12,
        color: `var(${periodColor})`, background: 'var(--paper)',
      }}>
        <span aria-hidden style={{ width: 7, height: 7, borderRadius: 4, background: `var(${periodColor})` }} />
        {period}
      </span>
      {/* Focus lands here, not on the first amount: the keyboard would cover
          what the sheet shows first (audit C-4). */}
      <h2 ref={titleRef} tabIndex={-1} className="figures" style={{ outline: 'none', margin: '10px 0 0', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
        {fill(t('pay.title'), { amount: formatMoney(pay.amount) })}
      </h2>
      <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--text-muted)' }}>{t('pay.lead')}</p>

      <h3 style={sectionTitle}>{t('pay.owned')}</h3>
      {ownedRows.length === 0 ? (
        <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>{fill(t('pay.ownedNone'), { period: periodWord })}</p>
      ) : (
        <>
          {shownOwned.map((tx) => (
            <div key={tx.id} style={rowStyle}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept || t('pay.noConcept')}</span>
              <span className="figures" style={{ fontWeight: 700 }}>{formatMoney(balanceAmount(tx))}</span>
            </div>
          ))}
          <div style={{ ...rowStyle, borderBottom: 'none', color: 'var(--text-muted)', fontSize: 13 }}>
            {ownedRows.length > shownOwned.length ? (
              <button
                type="button"
                data-testid="pay-owned-more"
                onClick={() => setAllOwned(true)}
                style={{ flex: 1, textAlign: 'left', border: 'none', background: 'none', padding: 0, font: 'inherit', color: 'var(--q10-text)', fontWeight: 600, cursor: 'pointer' }}
              >
                {fill(t('pay.ownedMore'), { n: ownedRows.length - shownOwned.length })}
              </button>
            ) : (
              <span style={{ flex: 1 }}>{t('pay.ownedTotal')}</span>
            )}
            <span className="figures" style={{ fontWeight: 700, color: 'var(--danger-text)' }}>{formatMoney(owned.amount)}</span>
          </div>
        </>
      )}

      <h3 style={sectionTitle}>{t('pay.toSave')}</h3>
      {entries.map((e) => {
        const key = e.id ?? NO_POCKET;
        const name = onlyUnassigned ? t('home.mySavings') : e.name;
        return (
          <label key={key} style={rowStyle}>
            <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: e.color, flex: 'none' }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
              <span className="figures" style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>
                {fill(t('pay.has'), { amount: formatMoney(e.balance) })}
              </span>
            </span>
            <span className="figures" style={{ color: 'var(--text-faint)', fontWeight: 600 }}>$</span>
            <input
              value={groupTyped(amounts[key] ?? '')}
              onChange={(ev) => {
                const digits = ev.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
                setTyped((a) => ({ ...a, [key]: digits }));
              }}
              placeholder="0"
              inputMode="numeric"
              aria-label={fill(t('pay.amountFor'), { name })}
              className="figures"
              style={{
                width: 120, textAlign: 'right', fontSize: 16, fontWeight: 700, color: 'var(--q10-text)', padding: '8px 10px',
                borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface-sunken)', outline: 'none',
              }}
            />
          </label>
        );
      })}

      <div
        data-testid="pay-free"
        style={{
          marginTop: 12, padding: 14, borderRadius: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
          background: tooMuch ? 'var(--danger-soft)' : 'var(--positive-soft)',
        }}
      >
        <span>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{fill(t('pay.free'), { period: periodWord })}</span>
          <span className="figures" style={{ display: 'block', fontSize: 22, fontWeight: 700, color: tooMuch ? 'var(--danger-text)' : 'var(--positive-text)' }}>
            {formatMoney(free)}
          </span>
        </span>
        <span className="figures" style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'right' }}>
          {tooMuch ? t('pay.tooMuch') : fill(t('pay.perDay'), { amount: formatMoney(Math.max(0, Math.floor(free / Math.max(1, days)))) })}
        </span>
      </div>

      <button
        type="button"
        onClick={() => void split()}
        disabled={toSave <= 0 || tooMuch || busy}
        aria-busy={busy}
        style={{
          width: '100%', marginTop: 16, height: 52, borderRadius: 16, border: 'none', fontSize: 17, fontWeight: 700,
          background: 'var(--q10)', color: 'var(--on-accent)', cursor: toSave <= 0 || tooMuch || busy ? 'default' : 'pointer',
          opacity: toSave <= 0 || tooMuch || busy ? 0.45 : 1,
        }}
      >
        {toSave > 0 ? fill(t('pay.splitAmount'), { amount: formatMoney(toSave) }) : t('pay.split')}
      </button>
      <button
        type="button"
        onClick={() => { snooze(pay.id); onClose(); }}
        style={{ width: '100%', marginTop: 8, height: 44, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}
      >
        {t('pay.notNow')}
      </button>
      <button
        type="button"
        onClick={() => close(true)}
        style={{ width: '100%', height: 44, border: 'none', background: 'none', color: 'var(--text-muted)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
      >
        {t('pay.never')}
      </button>
    </Sheet>
  );
}

const sectionTitle: React.CSSProperties = { margin: '18px 0 6px', fontSize: 16, fontWeight: 700 };
const rowStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--line)', fontSize: 15, minHeight: 44,
};
