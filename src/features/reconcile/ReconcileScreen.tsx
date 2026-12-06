import { useMemo, useRef, useState } from 'react';
import { useAllTransactions } from '@/data/local/allTransactions';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Screen } from '@/components/ui/Screen';
import { showToast } from '@/components/ui/Toast';
import { localRepository } from '@/data/local/localRepository';
import { formatMoney, groupTyped, parseMoney } from '@/domain/money/format';
import { cardPaidSince, expectedBalance, impliedBalance, savingsBackSince, sharedWithoutMethodSince, type ReconcileMark } from '@/domain/reconcile/reconcile';
import { isCardPayment, type Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { EMPTY } from '@/lib/empty';
import { runSafe } from '@/lib/runSafe';
import { nowISO, todayISO } from '@/lib/todayISO';
import { SettingsGroup, useSettingsBack } from '@/features/settings/ui';
import { markOf, withMark } from './marks';

/**
 * Cuadre con el banco: ONE question, "¿Cuánto tienes hoy entre cuentas y
 * efectivo?". If it differs from what the movements say, a dialog shows
 * what was expected, what the person has and the difference (red when
 * short, green when over). Guardar writes an "Ajuste de cuadre" that counts
 * in the quincena and the month; Cancelar writes nothing. Pending rows
 * already due can be marked from the dialog, because most differences are
 * something that happened but wasn't marked. See docs/consejo/audits/2026-11-10/.
 */
export function ReconcileScreen() {
  const t = useT();
  const back = useSettingsBack();
  const methods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  const transactions = useAllTransactions() ?? EMPTY;
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  const mark = settings ? markOf(settings) : null;
  const [text, setText] = useState('');
  const [asked, setAsked] = useState<number | null>(null);
  // A double tap on Guardar wrote two "Ajuste de cuadre" (audit FE-1/FE-2).
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const today = todayISO();
  const real = parseMoney(text);
  const creditIds = useMemo(() => new Set(methods.filter((m) => m.type === 'credit').map((m) => m.id)), [methods]);
  const expected = mark ? expectedBalance(transactions, creditIds, mark, today) : 0;
  const cardPaid = mark ? cardPaidSince(transactions, creditIds, mark, today) : 0;
  const savingsBack = mark ? savingsBackSince(transactions, creditIds, mark, today).reduce((n, x) => n + x.amount, 0) : 0;
  const sharedLoose = mark ? sharedWithoutMethodSince(transactions, mark, today).slice(0, 4) : [];
  // A card payment recorded on two phones offline: the sync cancelled the repeat (BE-6). Said until the next cuadre.
  const repeated = transactions.filter((x) => isCardPayment(x) && x.status === 'cancelled' && (!mark || x.updatedAt.slice(0, 10) >= mark.date));
  const waiting = transactions
    .filter((x) => x.status === 'pending' && x.date <= today && !x.savingsOut && !(x.paymentMethodId && creditIds.has(x.paymentMethodId)))
    .sort((x, y) => x.date.localeCompare(y.date))
    .slice(0, 4);

  /** Saved in Settings, so it syncs to every device. */
  function remember(next: typeof mark): Promise<unknown> {
    setText('');
    return settings ? runSafe(() => localRepository.saveSettings(withMark(settings, next, nowISO()))) : Promise.resolve();
  }

  /** The tap on "Cuadrar saldo": the first one, or an exact one, saves at once; the rest ask. */
  async function square() {
    if (real === null) return;
    if (mark && real !== expected) { setAsked(real); return; }
    const previous = mark;
    // The toast says it's saved once it is (a reload right after kept the old mark).
    await remember({ date: today, at: nowISO(), balance: real, implied: impliedBalance(transactions, creditIds, today) });
    showToast(previous ? t('reconcile.exact') : fill(t('reconcile.first'), { amount: formatMoney(real) }), () => void remember(previous));
  }

  /** One write at a time; a failure says so and leaves the dialog open. */
  async function guarded(fn: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await runSafe(fn); } finally { busyRef.current = false; setBusy(false); }
  }

  async function save() {
    if (asked === null || !mark) return;
    await guarded(() => doSave(asked, mark));
  }

  async function doSave(asked: number, mark: ReconcileMark) {
    const previous = mark;
    const diff = asked - expected;
    const now = nowISO();
    let adjust: Transaction | null = null;
    // A negative expected figure means something is missing from the app, not that money appeared: no adjustment.
    if (expected >= 0 && diff !== 0) {
      adjust = {
        id: crypto.randomUUID(), type: diff < 0 ? 'expense' : 'income', concept: t('reconcile.concept'),
        amount: Math.abs(diff), date: today, categoryId: null, paymentMethodId: null, status: 'paid',
        quincenaKey: null, notes: t('reconcile.note'), createdAt: now, updatedAt: now,
      };
      await localRepository.saveTransaction(adjust);
    }
    // The adjustment is saved first: it is inside `implied`, so the next cuadre never counts it twice.
    const implied = impliedBalance(adjust ? [...transactions, adjust] : transactions, creditIds, today);
    await remember({ date: today, at: now, balance: asked, implied, ...(adjust ? { adjustId: adjust.id } : {}) });
    setAsked(null);
    showToast(
      adjust ? fill(t(diff < 0 ? 'reconcile.adjustDown' : 'reconcile.adjustUp'), { amount: formatMoney(Math.abs(diff)) }) : t('reconcile.savedOnly'),
      () => { void remember(previous); if (adjust) void localRepository.deleteTransaction(adjust.id); },
    );
  }

  async function settle(tx: Transaction) {
    await guarded(() => localRepository.saveTransaction({ ...tx, status: 'paid', updatedAt: nowISO() }));
  }

  const diff = asked === null ? 0 : asked - expected;
  const short = diff < 0;
  const negative = expected < 0;
  const amount = formatMoney(Math.abs(diff));
  const dialog = asked !== null && mark && (
    <ConfirmSheet
      busy={busy}
      onResult={(choice) => { if (choice === 'confirm') void save(); else setAsked(null); }}
      options={{
        tone: 'q10',
        title: t('reconcile.dialogTitle'),
        body: negative
          ? fill(t('reconcile.negative'), { expected: formatMoney(expected), real: formatMoney(asked) })
          : fill(t('reconcile.since'), { date: dateLabel(mark.date, t) }),
        rows: [
          { label: t('reconcile.expected'), value: formatMoney(expected), ...(negative ? { tone: 'neg' as const } : {}) },
          { label: t('reconcile.have'), value: formatMoney(asked) },
          ...(negative || diff === 0 ? [] : [{
            label: t(short ? 'reconcile.short' : 'reconcile.over'),
            value: `${short ? '−' : '+'} ${amount}`,
            tone: short ? 'neg' as const : 'pos' as const,
          }]),
        ],
        confirmLabel: t('action.save'),
      }}
    >
      {!negative && cardPaid > 0 && (
        <p data-testid="reconcile-card-paid" style={{ margin: '14px 0 0', fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.4 }}>
          {fill(t('reconcile.cardPaid'), { amount: formatMoney(cardPaid) })}
        </p>
      )}
      {!negative && savingsBack > 0 && (
        <p data-testid="reconcile-savings-back" style={{ margin: '14px 0 0', fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.4 }}>
          {fill(t('reconcile.savingsBack'), { amount: formatMoney(savingsBack) })}
        </p>
      )}
      {sharedLoose.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <p style={{ margin: '0 0 6px', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('reconcile.sharedNoMethod')}</p>
          <div style={{ background: 'var(--surface-sunken)', borderRadius: 14, padding: '4px 0' }}>
            {sharedLoose.map((x) => (
              <div key={x.id} style={{ display: 'flex', gap: 8, padding: '6px 12px', fontSize: 'var(--fs-15)' }}>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.concept}</span>
                <span className="figures" style={{ color: 'var(--text-muted)' }}>− {formatMoney(x.amount)} · {dateLabel(x.date, t)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {waiting.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>{t('reconcile.didItHappen')}</div>
          <div style={{ background: 'var(--surface-sunken)', borderRadius: 14 }}>
            {waiting.map((x) => (
              <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px' }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 'var(--fs-15)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.concept}</span>
                  <span className="figures" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
                    {x.type === 'income' ? '+' : '−'} {formatMoney(x.amount)} · {dateLabel(x.date, t)}
                  </span>
                </span>
                <Button variant="secondary" disabled={busy} onClick={() => void settle(x)}>
                  {t(x.type === 'income' ? 'reconcile.gotIt' : 'reconcile.paidIt')}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
      {!negative && diff !== 0 && (
        <p style={{ margin: '14px 0 0', fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.4 }}>
          {fill(t(short ? 'reconcile.willExpense' : 'reconcile.willIncome'), { amount })}
        </p>
      )}
    </ConfirmSheet>
  );

  return (
    <Screen title={t('reconcile.title')} subtitle={t('reconcile.subtitle')} back={back}>
      <SettingsGroup
        title={t('reconcile.today')}
        note={mark ? fill(t('reconcile.last'), { date: dateLabel(mark.date, t), amount: formatMoney(mark.balance) }) : t('reconcile.never')}
      >
        <div style={{ padding: '12px 14px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
          <label htmlFor="reconcile-total" style={{ fontSize: 'var(--text-md)' }}>{t('reconcile.question')}</label>
          <input
            id="reconcile-total"
            data-testid="reconcile-total"
            inputMode="numeric"
            value={text}
            onChange={(e) => setText(groupTyped(e.target.value))}
            size={1}
            style={{ width: '100%', height: 46, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'var(--surface)', color: 'var(--text)', padding: '0 12px', fontSize: 'var(--fs-17)', fontFamily: 'inherit' }}
          />
          <Button full disabled={real === null || !settings} onClick={square}>{t('reconcile.button')}</Button>
          {repeated.map((x) => (
            <p key={x.id} data-testid="reconcile-repeated" style={{ margin: 0, fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.4 }}>
              {fill(t('reconcile.repeatedPayment'), { concept: x.concept, amount: formatMoney(x.amount) })}
            </p>
          ))}
        </div>
      </SettingsGroup>
      {dialog}
    </Screen>
  );
}
