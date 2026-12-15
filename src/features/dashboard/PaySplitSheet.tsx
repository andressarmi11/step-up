import { useEffect, useRef, useState } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { showToast } from '@/components/ui/Toast';
import { localRepository } from '@/data/local/localRepository';
import { useGoalLine, usePocketEntries } from '@/features/pockets/PocketsSheet';
import { formatMoney, groupTyped } from '@/domain/money/format';
import type { Outstanding } from '@/domain/totals/outstanding';
import { balanceAmount, SAVINGS_CATEGORY_ID, type Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { nowISO, todayISO } from '@/lib/todayISO';
import { runSafe } from '@/lib/runSafe';
import { snooze, setHandled, readTemplate, suggested, NO_POCKET, TEMPLATE_KEY } from './PaySplit';

/** The "Repartir" sheet, in its own chunk: it opens a few times a month (audit FE-10). */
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
  // A dated goal (idea 6) says what it needs per pay; last time's share still wins when there is one.
  const goalOf = useGoalLine(true);
  const perPayOf = (key: string) => {
    const e = entries.find((x) => (x.id ?? NO_POCKET) === key);
    return goalOf(e?.pocket, e?.balance ?? 0)?.perPay ?? null;
  };
  const valueOf = (key: string) => {
    if (typed[key] !== undefined) return typed[key];
    const last = suggested(template[key], pay.amount, currency);
    const goal = perPayOf(key);
    return last || (goal ? String(goal) : '');
  };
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
        display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-12)', fontWeight: 600, padding: '4px 10px', borderRadius: 14,
        color: `var(${periodColor})`, background: 'var(--paper)',
      }}>
        <span aria-hidden style={{ width: 7, height: 7, borderRadius: 4, background: `var(${periodColor})` }} />
        {period}
      </span>
      {/* Focus lands here, not on the first amount: the keyboard would cover
          what the sheet shows first (audit C-4). */}
      <h2 ref={titleRef} tabIndex={-1} className="figures" style={{ outline: 'none', margin: '10px 0 0', fontSize: 'var(--fs-22)', fontWeight: 600, letterSpacing: '-0.02em' }}>
        {fill(t('pay.title'), { amount: formatMoney(pay.amount) })}
      </h2>
      <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('pay.lead')}</p>

      <h3 style={sectionTitle}>{t('pay.owned')}</h3>
      {ownedRows.length === 0 ? (
        <p style={{ margin: 0, fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{fill(t('pay.ownedNone'), { period: periodWord })}</p>
      ) : (
        <>
          {shownOwned.map((tx) => (
            <div key={tx.id} style={rowStyle}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept || t('pay.noConcept')}</span>
              <span className="figures" style={{ fontWeight: 600 }}>{formatMoney(balanceAmount(tx))}</span>
            </div>
          ))}
          <div style={{ ...rowStyle, borderBottom: 'none', color: 'var(--text-muted)', fontSize: 'var(--fs-13)' }}>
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
            <span className="figures" style={{ fontWeight: 600, color: 'var(--danger-text)' }}>{formatMoney(owned.amount)}</span>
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
              <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
                {fill(t('pay.has'), { amount: formatMoney(e.balance) })}
              </span>
              {perPayOf(key) ? (
                <span data-testid="pay-goal" className="figures" style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--q10-text)', fontWeight: 600 }}>
                  {fill(t('pay.forGoal'), { amount: formatMoney(perPayOf(key)!) })}
                </span>
              ) : null}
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
                width: 120, textAlign: 'right', fontSize: 'var(--fs-17)', fontWeight: 600, color: 'var(--q10-text)', padding: '8px 10px',
                borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface-sunken)', outline: 'none',
              }}
            />
          </label>
        );
      })}

      <div
        data-testid="pay-free"
        style={{
          marginTop: 12, padding: 14, borderRadius: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
          background: tooMuch ? 'var(--danger-soft)' : 'var(--positive-soft)',
        }}
      >
        <span>
          <span style={{ display: 'block', fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-muted)' }}>{fill(t('pay.free'), { period: periodWord })}</span>
          <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-22)', fontWeight: 600, color: tooMuch ? 'var(--danger-text)' : 'var(--positive-text)' }}>
            {formatMoney(free)}
          </span>
        </span>
        <span className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', textAlign: 'right' }}>
          {tooMuch ? t('pay.tooMuch') : fill(t('pay.perDay'), { amount: formatMoney(Math.max(0, Math.floor(free / Math.max(1, days)))) })}
        </span>
      </div>

      <button
        type="button"
        onClick={() => void split()}
        disabled={toSave <= 0 || tooMuch || busy}
        aria-busy={busy}
        style={{
          width: '100%', marginTop: 16, height: 52, borderRadius: 14, border: 'none', fontSize: 'var(--fs-17)', fontWeight: 600,
          background: 'var(--action)', color: 'var(--on-action)', cursor: toSave <= 0 || tooMuch || busy ? 'default' : 'pointer',
          opacity: toSave <= 0 || tooMuch || busy ? 0.45 : 1,
        }}
      >
        {toSave > 0 ? fill(t('pay.splitAmount'), { amount: formatMoney(toSave) }) : t('pay.split')}
      </button>
      <button
        type="button"
        onClick={() => { snooze(pay.id); onClose(); }}
        style={{ width: '100%', marginTop: 8, height: 44, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-15)', fontWeight: 600, cursor: 'pointer' }}
      >
        {t('pay.notNow')}
      </button>
      <button
        type="button"
        onClick={() => close(true)}
        style={{ width: '100%', height: 44, border: 'none', background: 'none', color: 'var(--text-muted)', fontSize: 'var(--fs-13)', fontWeight: 600, cursor: 'pointer' }}
      >
        {t('pay.never')}
      </button>
    </Sheet>
  );
}

const sectionTitle: React.CSSProperties = { margin: '18px 0 6px', fontSize: 'var(--fs-17)', fontWeight: 600 };
const rowStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--line)', fontSize: 'var(--fs-15)', minHeight: 44,
};
