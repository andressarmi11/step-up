import { useT } from '@/i18n/language';
import { useAllTransactions } from '@/data/local/allTransactions';
import { showToast } from '@/components/ui/Toast';
import { fill } from '@/lib/dateLabels';
import { useMemo, useState } from 'react';
import { BottomSheet, SheetTopBar } from '@/features/settings/ui';
import { SheetSave } from '@/components/ui/SheetHeader';
import { partialPayment } from '@/domain/credit-card/partialPayment';
import { statementOwed } from '@/domain/credit-card/closesStatement';
import { parseMoney } from '@/domain/money/format';
import { useLiveQuery } from 'dexie-react-hooks';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/EmptyState';
import { localRepository } from '@/data/local/localRepository';
import { formatMoney } from '@/domain/money/format';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { groupByCard, type CreditCycleGroup } from '@/domain/credit-card/groupByCycle';
import type { AvailableCredit } from '@/domain/credit-card/availableCredit';
import { cardPaymentKey, type PaymentMethod, type Transaction } from '@/domain/types';
import { shortDay } from '@/lib/formatShortDate';
import { nowISO, todayISO } from '@/lib/todayISO';
import { haptic } from '@/lib/haptic';
import { EMPTY } from '@/lib/empty';
import { ChipRow } from '@/components/ui/ChipRow';
import { cardPaymentRow } from '@/domain/credit-card/cardPayment';
import { PayFromSheet } from './PayFromSheet';
import { CardPaySheet } from './CardPaySheet';
import { movedTo, paidEarly, samePayOn, statementRows } from '@/domain/period/move';
import { payDaysOf } from '@/domain/period/period';

/**
 * One section per card, with the cycles inside it.
 *
 * It used to lump the purchases from ALL cards into a single cycle
 * timeline: with two cards that pay on the same day, it added up money in
 * one row that gets paid separately, and the rows didn't even say which
 * card they belonged to. See domain/credit-card/groupByCycle.ts
 * (groupByCard).
 */
export function CreditCardScreen() {
  const t = useT();
  const transactions = useAllTransactions() ?? EMPTY;
  const paymentMethods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const today = todayISO();
  const cards = useMemo(
    () => groupByCard(paymentMethods, transactions, today),
    [paymentMethods, transactions, today],
  );

  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  // Where a statement can be paid from: every method that isn't a card.
  const accounts = useMemo(() => paymentMethods.filter((m) => m.type !== 'credit'), [paymentMethods]);
  const defaultFrom = accounts.find((m) => m.id === settings?.defaultPaymentMethodId)?.id ?? accounts[0]?.id ?? null;

  /** The movement that takes the payment out of `fromId` (D11 a): neutral for "Te queda", counted by the cuadre. */
  const paymentRow = (card: PaymentMethod, cycle: CreditCycleGroup, fromId: string, amount: number) =>
    cardPaymentRow({
      cardId: card.id, paymentDate: cycle.paymentDate, fromId, amount,
      concept: fill(t('card.paymentConcept'), { name: card.name }), today, now: nowISO(),
    });

  // "Marcar pagado" first asks which account the money left (audit 2026-11-15, FIN-1b).
  const [paying, setPaying] = useState<{ card: PaymentMethod; cycle: CreditCycleGroup } | null>(null);

  /** Marking the cycle paid is what frees up the credit. There is no
   *  "statement" entity: it's the status of its transactions. */
  async function markCyclePaid(card: PaymentMethod, cycle: CreditCycleGroup, fromId: string | null) {
    haptic('medium');
    setPaying(null);
    const changed = cycle.transactions.filter((tx) => tx.status !== 'paid');
    // The whole statement less what's already recorded, not only the rows still pending (audit 2026-12-05, FIN-1).
    const owed = statementOwed(card.id, cycle.paymentDate, transactions);
    const payment = fromId && owed > 0 ? paymentRow(card, cycle, fromId, owed) : null;
    const now = nowISO();
    const ticked = new Map(changed.map((tx) => [tx.id, { ...tx, status: 'paid' as const, updatedAt: now }]));
    // Paid before its day (Root's C, 2026-12-08): the statement's money leaves today.
    const early = payment && cycle.paymentDate > today
      ? paidEarly(statementRows(card.id, cycle.paymentDate, transactions).map((r) => ticked.get(r.id) ?? r), today, now) : [];
    const touched = [...new Map([...ticked, ...early.map((e) => [e.id, e] as const)]).values()];
    // The payment first: the statement stops showing "Marcar pagado" only
    // once its money is recorded, so leaving the screen can't lose it.
    if (payment) await localRepository.saveTransaction(payment);
    for (const tx of touched) await localRepository.saveTransaction(tx);
    const before = touched.map((tx) => transactions.find((x) => x.id === tx.id)!).filter(Boolean);
    // Reversible: a Deshacer instead of a confirmation (DIALOGOS.md §1).
    if (touched.length) {
      showToast(early.length ? fill(t('move.paidEarly'), { date: shortDay(cycle.paymentDate) }) : fill(t('cf.paidMany'), { n: changed.length }), () => {
        void Promise.all([
          ...before.map((tx) => localRepository.saveTransaction({ ...tx, updatedAt: nowISO() })),
          ...(payment ? [localRepository.deleteTransaction(payment.id)] : []),
        ]);
      });
    }
  }

  // "Pagarla antes" (2026-12-08): the card with its ruler of days.
  const [early, setEarly] = useState<{ card: PaymentMethod; cycle: CreditCycleGroup } | null>(null);
  async function moveCycle(card: PaymentMethod, cycle: CreditCycleGroup, day: string) {
    setEarly(null);
    const rows = statementRows(card.id, cycle.paymentDate, transactions);
    const now = nowISO();
    for (const tx of rows) await localRepository.saveTransaction(movedTo(tx, day, now));
    showToast(fill(t(day === cycle.paymentDate ? 'move.back' : 'move.done'), { date: shortDay(day) }), () => {
      void Promise.all(rows.map((tx) => localRepository.saveTransaction({ ...tx, updatedAt: nowISO() })));
    });
  }

  function askFrom(card: PaymentMethod, cycle: CreditCycleGroup) {
    if (accounts.length === 0) void markCyclePaid(card, cycle, null);
    else setPaying({ card, cycle });
  }

  // "Pagué otro monto": what wasn't paid moves to the next statement (domain/credit-card/partialPayment.ts).
  const [partial, setPartial] = useState<{ card: PaymentMethod; cycle: CreditCycleGroup } | null>(null);
  const [paidText, setPaidText] = useState('');
  const [partialFrom, setPartialFrom] = useState<string | null>(null);
  const paidAmount = parseMoney(paidText);
  const partialRows = partial && paidAmount
    ? partialPayment(partial.card, partial.cycle.paymentDate,
      [...partial.cycle.transactions, ...transactions.filter((x) => cardPaymentKey(x) === `${partial.card.id}:${partial.cycle.paymentDate}`)], paidAmount,
      { here: t('card.restHere'), next: t('card.restNext') }, nowISO())
    : null;

  async function savePartial() {
    if (!partialRows) return;
    haptic('medium');
    const { card, cycle } = partial!;
    const now = nowISO();
    // Paid before its day (Root's D3, audit 2026-12-09 FIN-9): like "Marcar
    // pagado", the statement's money leaves today; the rest still goes to the next one.
    const byId = new Map(partialRows.map((r) => [r.id, r]));
    const early = cycle.paymentDate > today
      ? paidEarly([...new Map([...statementRows(card.id, cycle.paymentDate, transactions), ...partialRows.filter((r) => r.cyclePaymentDate === cycle.paymentDate)]
        .map((r) => [r.id, byId.get(r.id) ?? r] as const)).values()], today, now)
      : [];
    for (const tx of [...new Map([...partialRows, ...early].map((r) => [r.id, r] as const)).values()]) await localRepository.saveTransaction(tx);
    const from = partialFrom ?? defaultFrom;
    if (from && paidAmount) await localRepository.saveTransaction(paymentRow(card, cycle, from, paidAmount));
    setPartial(null);
    setPaidText('');
    showToast(t('card.partialDone'));
  }

  const noCards = cards.length === 0;
  const noPurchases = cards.every((c) => c.cycles.length === 0);

  return (
    <Screen title={t('cards.title')} subtitle={t('cards.subtitle')} back={{ label: t('nav.home'), to: '/' }}>
      {noCards ? (
        <EmptyState
          title={t('cards.noCards')}
          body={t('cards.addOneInSettings')}
        />
      ) : noPurchases ? (
        <EmptyState
          title={t('cards.noPurchases')}
          body={t('cards.noPurchasesBody')}
        />
      ) : (
        cards.map(({ card, available, cycles }) => (
          <CardSection
            key={card.id}
            card={card}
            available={available}
            cycles={cycles}
            today={today}
            categoryById={categoryById}
            onMarkPaid={(cycle) => askFrom(card, cycle)}
            onPartial={(cycle) => { setPaidText(''); setPartialFrom(defaultFrom); setPartial({ card, cycle }); }}
            onEarly={(cycle) => setEarly({ card, cycle })}
          />
        ))
      )}

      {partial && (
        <BottomSheet label={t('card.partialTitle')} onClose={() => setPartial(null)}>
          <SheetTopBar title={t('card.partialTitle')} onCancel={() => setPartial(null)} />
          <p style={{ margin: '14px 0 6px', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
            {fill(t('card.partialOf'), { amount: formatMoney(partial.cycle.total) })}
          </p>
          <input
            data-testid="partial-amount"
            inputMode="numeric"
            autoFocus
            aria-label={t('card.partialLabel')}
            placeholder={t('card.partialLabel')}
            value={paidText}
            onChange={(e) => setPaidText(e.target.value.replace(/[^\d.,]/g, ''))}
            style={{ width: '100%', height: 50, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'var(--surface)', color: 'var(--text)', padding: '0 14px', fontSize: 'var(--fs-22)', fontFamily: 'inherit' }}
          />
          <p style={{ margin: '10px 0 0', fontSize: 'var(--text-sm)', lineHeight: 1.45, color: partialRows ? 'var(--danger-text)' : 'var(--text-muted)' }}>
            {partialRows
              ? fill(t('card.partialRest'), { amount: formatMoney(partial.cycle.total - (paidAmount ?? 0)) })
              : t('card.partialHint')}
          </p>
          {accounts.length > 0 && (
            <>
              <p style={{ margin: '14px 0 6px', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>{t('card.payFromLabel')}</p>
              <ChipRow
                items={accounts}
                keyOf={(m) => m.id}
                selected={partialFrom ?? defaultFrom}
                onSelect={(m) => setPartialFrom(m.id)}
                renderChip={(m) => m.name}
                ariaLabel={t('card.payFromLabel')}
                testId="partial-from"
              />
            </>
          )}
          <SheetSave onClick={() => void savePartial()} disabled={!partialRows} />
        </BottomSheet>
      )}

      {early && settings && (
        <CardPaySheet
          cardName={early.card.name}
          amount={statementOwed(early.card.id, early.cycle.paymentDate, transactions)}
          count={early.cycle.count}
          due={early.cycle.paymentDate}
          current={early.cycle.transactions.find((x) => x.payOn)?.payOn ?? early.cycle.paymentDate}
          today={today}
          payDays={payDaysOf(settings)}
          onMove={(day) => void moveCycle(early.card, early.cycle, day)}
          onPaid={() => { const { card, cycle } = early; setEarly(null); askFrom(card, cycle); }}
          onClose={() => setEarly(null)}
        />
      )}

      {paying && (
        <PayFromSheet accounts={accounts} onPick={(id) => void markCyclePaid(paying.card, paying.cycle, id)} onClose={() => setPaying(null)} />
      )}
    </Screen>
  );
}

function CardSection({ card, available, cycles, today, categoryById, onMarkPaid, onPartial, onEarly }: {
  card: PaymentMethod;
  available: AvailableCredit | null;
  cycles: CreditCycleGroup[];
  today: string;
  categoryById: Map<string, { icon: string }>;
  onMarkPaid: (cycle: CreditCycleGroup) => void;
  onPartial: (cycle: CreditCycleGroup) => void;
  onEarly: (cycle: CreditCycleGroup) => void;
}) {
  const t = useT();
  // When the open cycle closes: what's bought after it is paid a month later.
  const cut = (() => {
    const day = card.cutoffDay;
    if (!day) return null;
    const [y, m, d] = today.split('-').map(Number) as [number, number, number];
    const at = (yy: number, mm: number) => {
      const last = new Date(yy, mm, 0).getDate();
      return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
    };
    const date = d <= Math.min(day, new Date(y, m, 0).getDate()) ? at(y, m) : m === 12 ? at(y + 1, 1) : at(y, m + 1);
    const days = Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
    return { date, days };
  })();
  const usedPct = available && available.cupo > 0 ? Math.min(100, Math.max(0, (available.used / available.cupo) * 100)) : 0;
  return (
    // Esencial (Tarjeta de crédito): the card's name and cupo, then one white
    // card per cycle with what you pay, its purchases and "Marcar como pagada".
    <section style={{ marginBottom: 'var(--gap-xl)' }}>
      <header style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, margin: '0 4px 8px' }}>
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 600 }}>{card.name}</h2>
        {available && (
          <span style={{ textAlign: 'right' }}>
            <span className="figures" style={{ fontWeight: 600, color: available.available >= 0 ? 'var(--text)' : 'var(--danger-text)' }}>
              {formatMoney(available.available)}
            </span>
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-faint)' }}> {t('transactions.of')} {formatMoney(available.cupo)}</span>
          </span>
        )}
      </header>
      {cut && (
        <p data-testid="card-cut" className="figures" style={{ margin: '-4px 4px 10px', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
          {fill(t('cards.cutsOn'), { date: shortDay(cut.date) })}
          {' · '}
          {cut.days === 0 ? t('today.todayShort') : fill(t(cut.days === 1 ? 'home.pillDay' : 'home.pillDays'), { n: cut.days })}
        </p>
      )}
      {available && available.cupo > 0 && (
        <span aria-hidden style={{ display: 'block', height: 5, borderRadius: 3, background: 'var(--surface-sunken)', overflow: 'hidden', margin: '0 4px 12px' }}>
          <span style={{ display: 'block', height: '100%', width: `${usedPct}%`, borderRadius: 3, background: available.available < 0 ? 'var(--danger)' : 'var(--q10)' }} />
        </span>
      )}

      {cycles.length === 0 ? (
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-faint)', margin: '0 4px' }}>{t('cards.noPurchasesYet')}</p>
      ) : (
        cycles.map((cycle) => {
          const isNext = cycle.paymentDate >= today;
          const unpaid = cycle.transactions.some((t) => t.status !== 'paid');
          const overdue = cycle.paymentDate < today && unpaid;
          const plannedOn = samePayOn(cycle.transactions.filter((x) => x.status !== 'paid'));
          return (
            <div key={cycle.paymentDate} style={{
              background: overdue ? 'var(--danger-soft)' : 'var(--surface)', borderRadius: 14, padding: '14px 16px 12px', marginBottom: 12,
            }}>
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 'var(--text-sm)', fontWeight: 500, color: overdue ? 'var(--danger-text)' : isNext ? 'var(--text)' : 'var(--text-muted)' }}>
                <span>{overdue ? t('cards.overdueOn') : t('cards.dueOn')} {shortDay(cycle.paymentDate)}</span>
                {/* Moved with "Pagarla el…": the day you'll pay it, the bank's date stays. */}
                {unpaid && plannedOn && (
                  <span data-testid="card-stamp" style={{ fontSize: 'var(--fs-12)', fontWeight: 700, padding: '3px 9px', borderRadius: 999, color: 'var(--q10-text)', background: 'color-mix(in srgb, var(--q10) 14%, transparent)' }}>
                    {fill(t('cardPay.stamp'), { date: shortDay(plannedOn) })}
                  </span>
                )}
              </span>
              <span className="figures" style={{ display: 'block', fontWeight: 700, fontSize: 'var(--fs-34)', letterSpacing: '-.02em', lineHeight: 1.15, margin: '2px 0 8px' }}>
                {formatMoney(cycle.total)}
              </span>

              {cycle.transactions.map((tx) => (
                <PurchaseRow key={tx.id} tx={tx} icon={tx.categoryId ? categoryById.get(tx.categoryId)?.icon : undefined} />
              ))}

              <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', padding: '10px 0 0' }}>
                {cycle.count} {cycle.count === 1 ? t('cards.purchase') : t('cards.purchases')} {t('cards.inThisCycle')}
              </span>
              {unpaid && (
                <button
                  type="button"
                  onClick={() => onMarkPaid(cycle)}
                  style={{
                    marginTop: 12, width: '100%', minHeight: 46, borderRadius: 999, border: 'none',
                    background: 'var(--action)', color: 'var(--on-action)', fontWeight: 600, fontSize: 'var(--text-md)', cursor: 'pointer',
                  }}
                >
                  {t('cards.markPaid')}
                </button>
              )}
              {unpaid && cycle.paymentDate > today && (
                <button
                  type="button"
                  data-testid="card-pay-early"
                  onClick={() => onEarly(cycle)}
                  style={{ marginTop: 4, width: '100%', minHeight: 44, border: 'none', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--text-md)', cursor: 'pointer' }}
                >
                  {t('cardPay.payEarly')}
                </button>
              )}
              {unpaid && cycle.total > 0 && (
                <button
                  type="button"
                  data-testid="partial-pay"
                  onClick={() => onPartial(cycle)}
                  style={{ marginTop: 4, width: '100%', minHeight: 44, border: 'none', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--text-md)', cursor: 'pointer' }}
                >
                  {t('card.partialButton')}
                </button>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}

function PurchaseRow({ tx, icon }: { tx: Transaction; icon?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderTop: '0.5px solid var(--line-strong)', opacity: tx.status === 'paid' ? 0.55 : 1 }}>
      <span aria-hidden style={{ width: 30, height: 30, borderRadius: 8, flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)' }}>
        <CategoryIcon icon={icon} size={17} color="var(--text-muted)" />
      </span>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 'var(--fs-15)' }}>{tx.concept}</span>
      <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{shortDay(tx.date)}</span>
      {/* A refund or a credit takes away from the statement (propuesta 5). */}
      <span className="figures" style={{ fontWeight: 600, fontSize: 'var(--fs-15)', color: tx.type === 'income' ? 'var(--positive-text)' : undefined }}>
        {tx.type === 'income' ? `− ${formatMoney(tx.amount)}` : formatMoney(tx.amount)}
      </span>
    </div>
  );
}
