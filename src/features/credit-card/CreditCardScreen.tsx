import { useT } from '@/i18n/language';
import { showToast } from '@/components/ui/Toast';
import { fill } from '@/lib/dateLabels';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/EmptyState';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { formatMoney } from '@/domain/money/format';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { groupByCard, type CreditCycleGroup } from '@/domain/credit-card/groupByCycle';
import type { AvailableCredit } from '@/domain/credit-card/availableCredit';
import type { PaymentMethod, Transaction } from '@/domain/types';
import { shortDay } from '@/lib/formatShortDate';
import { nowISO, todayISO } from '@/lib/todayISO';
import { haptic } from '@/lib/haptic';
import { EMPTY } from '@/lib/empty';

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
  const navigate = useNavigate();
  const transactions = useLiveQuery(() => db.transactions.toArray(), []) ?? EMPTY;
  const paymentMethods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const today = todayISO();
  const cards = useMemo(
    () => groupByCard(paymentMethods, transactions, today),
    [paymentMethods, transactions, today],
  );

  /** Marking the cycle paid is what frees up the credit. There is no
   *  "statement" entity: it's the status of its transactions. */
  async function markCyclePaid(cycle: CreditCycleGroup) {
    haptic('medium');
    const changed = cycle.transactions.filter((tx) => tx.status !== 'paid');
    for (const tx of changed) await localRepository.saveTransaction({ ...tx, status: 'paid', updatedAt: nowISO() });
    // Reversible: a Deshacer instead of a confirmation (DIALOGOS.md §1).
    if (changed.length) {
      showToast(fill(t('cf.paidMany'), { n: changed.length }), () => {
        void Promise.all(changed.map((tx) => localRepository.saveTransaction({ ...tx, updatedAt: nowISO() })));
      });
    }
  }

  const noCards = cards.length === 0;
  const noPurchases = cards.every((c) => c.cycles.length === 0);

  return (
    <Screen title={t('cards.title')} subtitle={t('cards.subtitle')}>
      <button
        type="button"
        onClick={() => navigate(-1)}
        style={{
          marginBottom: 14, background: 'none', border: 'none', color: 'var(--q10-text)', fontWeight: 500, cursor: 'pointer',
          padding: 0, minHeight: 'var(--tap)', fontSize: 'var(--text-md)', display: 'inline-flex', alignItems: 'center', gap: 2,
        }}
      >
        <span aria-hidden style={{ fontSize: 24, lineHeight: 1, marginTop: -2 }}>‹</span>
        {t('nav.back')}
      </button>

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
            onMarkPaid={markCyclePaid}
          />
        ))
      )}
    </Screen>
  );
}

function CardSection({ card, available, cycles, today, categoryById, onMarkPaid }: {
  card: PaymentMethod;
  available: AvailableCredit | null;
  cycles: CreditCycleGroup[];
  today: string;
  categoryById: Map<string, { icon: string }>;
  onMarkPaid: (cycle: CreditCycleGroup) => void;
}) {
  const t = useT();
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
          return (
            <div key={cycle.paymentDate} style={{
              background: overdue ? 'var(--danger-soft)' : 'var(--surface)', borderRadius: 12, padding: '14px 16px 12px', marginBottom: 12,
            }}>
              <span style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: 500, color: overdue ? 'var(--danger-text)' : isNext ? 'var(--q25-text)' : 'var(--text-muted)' }}>
                {overdue ? t('cards.overdueOn') : t('cards.dueOn')} {shortDay(cycle.paymentDate)}
              </span>
              <span className="figures" style={{ display: 'block', fontWeight: 700, fontSize: 30, letterSpacing: '-.02em', lineHeight: 1.15, margin: '2px 0 8px' }}>
                {formatMoney(cycle.total)}
              </span>

              {cycle.transactions.map((tx) => (
                <PurchaseRow key={tx.id} tx={tx} icon={tx.categoryId ? categoryById.get(tx.categoryId)?.icon : undefined} />
              ))}

              <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', padding: '10px 0 0' }}>
                {cycle.count} {cycle.count === 1 ? t('cards.purchase') : t('cards.purchases')} {t('cards.inThisCycle')}
              </span>
              {unpaid && (
                <button
                  type="button"
                  onClick={() => onMarkPaid(cycle)}
                  style={{
                    marginTop: 12, width: '100%', minHeight: 46, borderRadius: 23, border: 'none',
                    background: 'var(--q10)', color: 'var(--on-accent)', fontWeight: 600, fontSize: 'var(--text-md)', cursor: 'pointer',
                  }}
                >
                  {t('cards.markPaid')}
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
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 15 }}>{tx.concept}</span>
      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{shortDay(tx.date)}</span>
      <span className="figures" style={{ fontWeight: 600, fontSize: 14 }}>{formatMoney(tx.amount)}</span>
    </div>
  );
}
