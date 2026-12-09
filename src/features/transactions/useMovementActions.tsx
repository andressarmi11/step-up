import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconCheck, IconTrash } from '@tabler/icons-react';
import { useLanguage } from '@/i18n/language';
import { runSafe } from '@/lib/runSafe';
import { useConfirm } from '@/components/ui/ConfirmSheet';
import { showToast } from '@/components/ui/Toast';
import { isSharedMonth } from '@/domain/shared/effect';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { deleteInstallmentPlan, createInstallmentPlan } from '@/data/local/installmentPlans';
import { maybeScheduleReminder } from '@/features/notifications/scheduleReminder';
import { formatMoney, formatSigned } from '@/domain/money/format';
import { fill } from '@/lib/dateLabels';
import { nowISO, todayISO } from '@/lib/todayISO';
import { closedBySelection, closesStatement, type ClosedStatement } from '@/domain/credit-card/closesStatement';
import { cardPaymentRow } from '@/domain/credit-card/cardPayment';
import { PayFromSheet } from '@/features/credit-card/PayFromSheet';
import { CardPaySheet } from '@/features/credit-card/CardPaySheet';
import { statementOwed } from '@/domain/credit-card/closesStatement';
import { movedTo, paidEarly, samePayOn, statementRows } from '@/domain/period/move';
import { payDaysOf } from '@/domain/period/period';
import { shortDay } from '@/lib/formatShortDate';
import { isCardPayment } from '@/domain/types';
import { MoveSheet } from './MoveSheet';
import type { Category, PaymentMethod, Settings, Transaction } from '@/domain/types';
import { canDeleteHere, useActiveSharedGroups } from './sharedDeletable';
import { TransactionForm, type Prefill } from './TransactionForm';

/**
 * What a movement row can do, wherever it's listed (Movimientos and, since
 * 1.37.0, Inicio's Lista and Calendario): open its form (Editar, Duplicar,
 * Eliminar with "¿Seguro?"), tick it paid with Deshacer (asking which
 * account paid when it closes a card statement), and mark or delete a
 * selection. `dialogs` holds the sheets these open: render it once.
 */
export function useMovementActions({ transactions, categories, paymentMethods, settings }: {
  transactions: readonly Transaction[];
  categories: readonly Category[];
  paymentMethods: readonly PaymentMethod[];
  settings: Settings;
}) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const today = todayISO();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [prefill, setPrefill] = useState<Prefill | undefined>();
  const [applying, setApplying] = useState(false);
  const methodById = useMemo(() => new Map(paymentMethods.map((m) => [m.id, m])), [paymentMethods]);
  // A shared account's rows come back from the account: they're deleted
  // there, not here (unless the user already left it).
  const activeShared = useActiveSharedGroups();

  /** The form for a new movement, filled with what's known. */
  const openNew = useCallback((next: Prefill) => {
    setEditing(null);
    setPrefill(next);
    setFormOpen(true);
  }, []);

  // A shared account's month row opens the account; everything else, its form.
  function openTx(tx: Transaction) {
    if (isSharedMonth(tx) && tx.sharedGroupId) navigate(`/compartidas/${tx.sharedGroupId}`);
    else { setEditing(tx); setFormOpen(true); }
  }

  // The last pending purchase of a statement asks which account paid it (D2, 2026-11-23).
  const accounts = useMemo(() => paymentMethods.filter((m) => m.type !== 'credit'), [paymentMethods]);
  // What's being marked paid and the statements it closes, while the account is picked.
  const [closing, setClosing] = useState<{ txs: Transaction[]; statements: ClosedStatement[] } | null>(null);
  function closeStatement(fromId: string | null) {
    return runSafe(() => saveClosing(fromId));
  }
  async function saveClosing(fromId: string | null) {
    if (!closing) return;
    const { txs, statements } = closing;
    setClosing(null);
    const now = nowISO();
    const payments = fromId ? statements.map(({ cardId, paymentDate, amount }) => cardPaymentRow({
      cardId, paymentDate, fromId, amount, today,
      concept: fill(t('card.paymentConcept'), { name: methodById.get(cardId)?.name ?? '' }), now,
    })) : [];
    const ticked = new Map(txs.map((tx) => [tx.id, { ...tx, status: 'paid' as const, updatedAt: now }]));
    // Paid before its day (Root's C, 2026-12-08): the statement's money leaves today.
    const early = fromId ? statements.flatMap(({ cardId, paymentDate }) => (paymentDate > today
      ? paidEarly(statementRows(cardId, paymentDate, transactions).map((r) => ticked.get(r.id) ?? r), today, now) : [])) : [];
    for (const tx of [...ticked.values()].filter((x) => !early.some((e) => e.id === x.id))) await localRepository.saveTransaction(tx);
    for (const tx of early) await localRepository.saveTransaction(tx);
    for (const payment of payments) await localRepository.saveTransaction(payment);
    const undoEarly = early.filter((e) => !ticked.has(e.id)).map((e) => transactions.find((x) => x.id === e.id)!).filter(Boolean);
    const firstDue = statements.find((s) => s.paymentDate > today)?.paymentDate;
    showToast(early.length && firstDue ? fill(t('move.paidEarly'), { date: shortDay(firstDue) })
      : txs.length === 1 ? t('cf.paidOne') : fill(t('cf.paidMany'), { n: txs.length }), () => {
      const later = nowISO();
      void Promise.all([
        ...[...txs, ...undoEarly].map((tx) => localRepository.saveTransaction({ ...tx, updatedAt: later })),
        ...payments.map((payment) => localRepository.deleteTransaction(payment.id)),
      ]);
    });
  }

  async function togglePaid(tx: Transaction) {
    if (isSharedMonth(tx)) return openTx(tx);
    const closes = accounts.length > 0 ? closesStatement(tx, transactions) : null;
    if (closes) { setClosing({ txs: [tx], statements: [closes] }); return; }
    const paid = tx.status !== 'paid';
    await localRepository.saveTransaction({ ...tx, status: paid ? 'paid' : 'pending', updatedAt: new Date().toISOString() });
    // Reversible: no confirmation, a Deshacer instead (DIALOGOS.md §1).
    showToast(t(paid ? (tx.type === 'income' ? 'cf.receivedOne' : 'cf.paidOne') : 'cf.pendingOne'), () => {
      void localRepository.saveTransaction({ ...tx, updatedAt: new Date().toISOString() });
    });
  }

  /** Marks the chosen ones paid, after "¿Seguro?". True when it did. */
  async function markPaid(selected: readonly Transaction[]): Promise<boolean> {
    const pending = selected.filter((tx) => tx.status !== 'paid');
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
      if (!ok) return false;
    }
    const changed = selected.filter((tx) => tx.status !== 'paid'); // already paid: don't move its date
    // A selection that leaves a card statement paid asks which account paid it, like ticking its last purchase (FIN-4).
    const closes = accounts.length > 0 ? closedBySelection(changed, transactions) : [];
    if (closes.length > 0) { setClosing({ txs: changed, statements: closes }); return true; }
    setApplying(true);
    try {
      const now = new Date().toISOString();
      for (const tx of changed) await localRepository.saveTransaction({ ...tx, status: 'paid', updatedAt: now });
      // Reversible: no confirmation, a Deshacer instead (DIALOGOS.md §1).
      if (changed.length) {
        showToast(fill(t('cf.paidMany'), { n: changed.length }), () => {
          const later = new Date().toISOString();
          void Promise.all(changed.map((tx) => localRepository.saveTransaction({ ...tx, updatedAt: later })));
        });
      }
      return true;
    } catch (err) {
      // Not in silence (FE-10): the selection stays, with the reason.
      console.error(err);
      showToast(t('error.saveFailed'));
      return false;
    } finally {
      setApplying(false);
    }
  }

  /** Deletes the chosen ones, after "¿Seguro?" with the total. True when it did. */
  async function deleteMany(selected: readonly Transaction[]): Promise<boolean> {
    const deletable = selected.filter((tx) => canDeleteHere(tx, activeShared));
    const sharedSelected = selected.length - deletable.length;
    const skipped = sharedSelected > 0
      ? ' ' + fill(t(sharedSelected === 1 ? 'transactions.sharedSkippedOne' : 'transactions.sharedSkippedMany'), { n: sharedSelected })
      : '';
    if (deletable.length === 0) {
      showToast(t('transactions.sharedOnlyTitle') + '.' + skipped);
      return false;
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
    if (!ok) return false;
    setApplying(true);
    try {
      // All or nothing: a reload half way must not leave part of the selection behind.
      await db.transaction('rw', [db.transactions, db.reminders, db.deletions], async () => {
        for (const tx of deletable) await localRepository.deleteTransaction(tx.id);
      });
      return true;
    } catch (err) {
      // Not in silence (FE-10): the selection stays, with the reason.
      console.error(err);
      showToast(t('error.saveFailed'));
      return false;
    } finally {
      setApplying(false);
    }
  }

  // One write at a time (audit FE-2): a double tap on Guardar, Duplicar or
  // Eliminar wrote twice. A failure says so and the form stays open.
  const writingRef = useRef(false);
  async function once(fn: () => Promise<void>) {
    if (writingRef.current) return;
    writingRef.current = true;
    try { await runSafe(fn); } finally { writingRef.current = false; }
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

  // "Mover a…" (Root, 2026-12-08): the glass menu of a long press, and
  // "Pagarla el…" for a card statement. Every move has its Deshacer.
  const payDays = payDaysOf(settings);
  const [cardPay, setCardPay] = useState<{ cardId: string; due: string } | null>(null);

  async function saveMoves(rows: readonly Transaction[], day: string) {
    const now = nowISO();
    const moved = rows.map((tx) => movedTo(tx, day, now));
    for (const tx of moved) {
      await localRepository.saveTransaction(tx);
      void maybeScheduleReminder(tx, settings).catch((e: unknown) => console.error(e));
    }
    const back = moved.every((tx) => !tx.payOn);
    showToast(back ? fill(t('move.back'), { date: shortDay(day) })
      : rows.length === 1 ? fill(t('move.done'), { date: shortDay(day) }) : fill(t('move.doneMany'), { n: rows.length, date: shortDay(day) }), () => {
      // Undo puts the reminder back on the old day too (audit 2026-12-09, FE-11).
      const later = nowISO();
      void runSafe(() => Promise.all(rows.map(async (tx) => {
        const back = { ...tx, updatedAt: later };
        await localRepository.saveTransaction(back);
        void maybeScheduleReminder(back, settings).catch((e: unknown) => console.error(e));
      })));
    });
  }


  /**
   * Can it be moved from here: not a shared account's row, a card payment,
   * cancelled, or already paid (its money already left: audit 2026-12-09, D4 a).
   */
  const movable = (tx: Transaction) => !tx.sharedGroupId && !tx.sharedKind && !isCardPayment(tx) && tx.status !== 'cancelled' && tx.status !== 'paid';
  // "¿Cuándo sale la plata?" (first-round design): from "Sale la plata" in the form or "Mover" in a selection.
  const [moving, setMoving] = useState<{ rows: Transaction[]; done?: () => void } | null>(null);
  /** Opens the sheet for these; false when none can be moved here. */
  function openMove(rows: readonly Transaction[], done?: () => void): boolean {
    const ok = rows.filter(movable);
    if (ok.length === 0) {
      showToast(t(rows.some((r) => r.sharedGroupId || r.sharedKind) ? 'move.sharedHint' : 'move.paidHint'));
      return false;
    }
    setMoving({ rows: ok, done });
    return true;
  }
  /** The whole statement to `day` ("Pagarla el…"); its due date stays. */
  const moveStatement = (cardId: string, due: string, day: string) =>
    runSafe(() => saveMoves(statementRows(cardId, due, transactions), day));
  function openCardPay(cardId: string, due: string) {
    if (due > today) setCardPay({ cardId, due });
  }

  /** A card purchase whose statement isn't paid yet and is still to come. */
  const cardOf = (tx: Transaction) => (tx.cyclePaymentDate && tx.paymentMethodId && methodById.get(tx.paymentMethodId)?.type === 'credit'
    && tx.cyclePaymentDate > today ? { cardId: tx.paymentMethodId, due: tx.cyclePaymentDate } : null);

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    setPrefill(undefined);
  }

  const dialogs = (<>
    {moving && (() => {
      const one = moving.rows.length === 1 ? moving.rows[0]! : null;
      const card = one ? cardOf(one) : null;
      return (
        <MoveSheet
          rows={moving.rows}
          statement={card ? { due: card.due, rows: statementRows(card.cardId, card.due, transactions) } : undefined}
          today={today}
          payDays={payDays}
          onConfirm={(day, scope) => {
            const rows = scope === 'all' && card ? statementRows(card.cardId, card.due, transactions) : moving.rows;
            const done = moving.done;
            setMoving(null);
            void runSafe(() => saveMoves(rows, day)).then(() => done?.());
          }}
          onClose={() => setMoving(null)}
        />
      );
    })()}
    {cardPay && (() => {
      const rows = statementRows(cardPay.cardId, cardPay.due, transactions);
      const pending = rows.filter((r) => r.status !== 'paid');
      return (
        <CardPaySheet
          cardName={methodById.get(cardPay.cardId)?.name ?? ''}
          amount={statementOwed(cardPay.cardId, cardPay.due, transactions)}
          count={rows.filter((r) => r.type === 'expense').length}
          due={cardPay.due}
          current={samePayOn(pending.length ? pending : rows) ?? cardPay.due}
          today={today}
          payDays={payDays}
          onMove={(day) => { setCardPay(null); void moveStatement(cardPay.cardId, cardPay.due, day); }}
          onPaid={() => { setCardPay(null); void markPaid(pending); }}
          onClose={() => setCardPay(null)}
        />
      );
    })()}
    {closing && <PayFromSheet accounts={accounts} onPick={(id) => void closeStatement(id)} onClose={() => setClosing(null)} />}
    {formOpen && (
      <TransactionForm
        existing={editing}
        prefill={editing ? undefined : prefill}
        categories={categories as Category[]}
        paymentMethods={paymentMethods as PaymentMethod[]}
        defaultPaymentMethodId={settings.defaultPaymentMethodId ?? paymentMethods.find((m) => m.isDefault)?.id ?? null}
        mainCurrency={settings.currency}
        quickCurrencies={settings.quickCurrencies}
        onSave={(tx, plan) => once(() => saveTx(tx, plan))}
        onDelete={editing ? () => once(deleteTx) : undefined}
        onDuplicate={editing ? () => once(duplicateTx) : undefined}
        onCancel={closeForm}
        onRecurring={editing ? undefined : () => { closeForm(); navigate('/ajustes/recurrentes?nuevo=1'); }}
        onMove={editing && movable(editing) ? (edited) => once(async () => { const tx = edited ?? editing; if (edited) await saveTx(edited); else closeForm(); openMove([tx]); }) : undefined}
      />
    )}
  </>);

  return { openTx, openNew, togglePaid, markPaid, deleteMany, applying, dialogs, openCardPay, moveStatement, openMove };
}
