import { useLanguage } from '@/i18n/language';
import { useAllTransactions } from '@/data/local/allTransactions';
import { runSafe } from '@/lib/runSafe';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Screen } from '@/components/ui/Screen';
import { localRepository } from '@/data/local/localRepository';
import { db } from '@/data/db';
import { formatMoney } from '@/domain/money/format';
import { calculateAvailableCredit } from '@/domain/credit-card/availableCredit';
import { cashInWallet } from '@/domain/totals/cashWallet';
import { moveToNewCycle } from '@/domain/credit-card/cycle';
import { isCashMove, type PaymentMethod, type Transaction } from '@/domain/types';
import { DashedButton, useSettingsBack } from '@/features/settings/ui';
import { showToast } from '@/components/ui/Toast';
import { CardNetworkLogo } from './CardNetworkLogo';
import { CashBillArt } from './CashBillArt';
import { Logo } from '@/components/ui/Logo';
import { CARD_COLORS, defaultCardColor, type CardLook } from './cardLooks';
import { PaymentMethodForm } from './PaymentMethodForm';
import { nowISO, todayISO } from '@/lib/todayISO';
import { fill } from '@/lib/dateLabels';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { EMPTY } from '@/lib/empty';
import type { TextKey } from '@/i18n/texts';

const TYPE_LABEL: Record<PaymentMethod['type'], TextKey> = {
  debit: 'methods.debit', credit: 'methods.credit', cash: 'methods.cash', transfer: 'methods.transfer',
};

const CARD_HEIGHT = 216;
/** How much of a closed card the next one covers: 56px of its top stays in sight. */
const STACK_OVERLAP = -160;

/**
 * Métodos de pago as a wallet (MONEDAS-Y-METODOS.md §2): stacked cards that
 * each show their top strip, all closed at first (the last one shows whole
 * because nothing covers it); tapping one opens it and pushes the next one
 * down (350 ms), only one open at a time. Tapping the open card edits it;
 * network and color change only there. Debit, credit, cash in that order, never re-sorted
 * by which is open. No card number, expiry or CVV anywhere.
 */
const TYPE_ORDER = ['debit', 'credit', 'cash', 'transfer'];

/** "15" / "15th": the prototype's English writes the days as ordinals. */
function ordinalDay(day: number, language: string): string {
  if (language !== 'en') return String(day);
  const s = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th';
  return `${day}${s}`;
}

export function PaymentMethodsScreen() {
  const { t, language } = useLanguage();
  const back = useSettingsBack();
  const methods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  // Debit, credit, cash (prototype order); within a type, as stored.
  const sortedMethods = useMemo(
    () => [...methods].sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)),
    [methods],
  );
  // Only the ones with a method: the wallet counts uses and what each card has used (audit C-13).
  const all = useAllTransactions();
  const transactions = useMemo(() => all?.filter((t) => !!t.paymentMethodId) ?? EMPTY, [all]);
  // A retiro whose account wasn't recognized still fills the wallet.
  const looseCash = useMemo(() => all?.filter((t) => !t.paymentMethodId && isCashMove(t)) ?? EMPTY, [all]);
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayISO();
  const defaultId = settings?.defaultPaymentMethodId ?? methods.find((m) => m.isDefault)?.id ?? null;
  // Starts with every card closed; a deleted card closes too.
  const selected = sortedMethods.some((m) => m.id === openId) ? openId : null;
  const holder = settings?.displayName.trim().toUpperCase() || t('methods.holderFallback').toUpperCase();

  const usageByMethod = useMemo(() => {
    const account = new Map<string, number>();
    for (const tx of transactions) {
      if (!tx.paymentMethodId) continue;
      account.set(tx.paymentMethodId, (account.get(tx.paymentMethodId) ?? 0) + 1);
    }
    return account;
  }, [transactions]);

  async function handleSave(method: PaymentMethod, useAsDefault: boolean) {
    const before = methods.find((m) => m.id === method.id);
    if (!(await runSafe(() => localRepository.savePaymentMethod(method).then(() => true)))) return;
    // New cut or pay day: what's still owed moves to the new cycle (A-6).
    if (before && method.type === 'credit'
      && (before.cutoffDay !== method.cutoffDay || before.paymentDay !== method.paymentDay)) {
      const owed = await db.transactions.where('paymentMethodId').equals(method.id).toArray();
      const moved = moveToNewCycle(owed, method).map((tx) => ({ ...tx, updatedAt: nowISO() }));
      if (moved.length > 0) {
        const old = owed.filter((tx) => moved.some((m) => m.id === tx.id));
        await Promise.all(moved.map((tx) => localRepository.saveTransaction(tx)));
        showToast(fill(t(moved.length === 1 ? 'methods.movedOne' : 'methods.movedMany'), { n: moved.length }), () => {
          void Promise.all(old.map((tx) => localRepository.saveTransaction({ ...tx, updatedAt: nowISO() })));
        });
      }
    }
    if (settings) {
      const wasDefault = defaultId === method.id;
      if (useAsDefault && !wasDefault) await localRepository.saveSettings({ ...settings, defaultPaymentMethodId: method.id });
      if (!useAsDefault && wasDefault) await localRepository.saveSettings({ ...settings, defaultPaymentMethodId: null });
    }
    setOpenId(method.id);
    setEditing(null);
    setCreating(false);
  }

  async function makeDefault(m: PaymentMethod) {
    if (!settings) return;
    if (!(await runSafe(() => localRepository.saveSettings({ ...settings, defaultPaymentMethodId: m.id }).then(() => true)))) return;
    showToast(fill(t('methods.nowDefault'), { name: m.name }));
  }

  async function handleDelete() {
    if (!editing) return;
    // Unpaid card purchases stay in "Falta pagar" with no statement to pay
    // them off: say how many before deleting (audit A-8).
    const unpaid = (await db.transactions.where('paymentMethodId').equals(editing.id).toArray())
      .filter((tx) => tx.cyclePaymentDate && tx.status !== 'paid' && tx.status !== 'cancelled').length;
    const body = unpaid > 0 ? `${fill(t('cf.deleteMethodUnpaid'), { n: unpaid })} ${t('cf.deleteMethodBody')}` : t('cf.deleteMethodBody');
    if (!(await confirmAction({
      tone: 'neg', title: fill(t('cf.deleteMethodTitle'), { name: editing.name }), body,
      confirmLabel: t('action.delete'),
    }))) return;
    await localRepository.deletePaymentMethod(editing.id);
    if (settings && settings.defaultPaymentMethodId === editing.id) {
      await localRepository.saveSettings({ ...settings, defaultPaymentMethodId: null });
    }
    setEditing(null);
  }

  let creditCount = 0;
  return (
    <Screen title={t('methods.title')} subtitle={t('set.methodsIntro')} back={back}>
      {methods.length > 0 && (
        <div className="wallet-stack" style={{ display: 'flex', flexDirection: 'column', paddingTop: 6 }}>
          {sortedMethods.map((m, i) => {
            // Cash always looks like a bill: its color can't be changed.
            const look = CARD_COLORS[m.type === 'cash' ? 'green' : m.color ?? defaultCardColor(m.type, m.type === 'credit' ? creditCount++ : 0)];
            const prevOpen = i > 0 && sortedMethods[i - 1]!.id === selected;
            return (
              <WalletCard
                key={m.id}
                method={m}
                look={look}
                z={i + 1}
                marginTop={i === 0 ? 0 : prevOpen ? 14 : STACK_OVERLAP}
                open={m.id === selected}
                isDefault={m.id === defaultId}
                holder={holder}
                transactions={m.type === 'cash' && looseCash.length ? [...transactions, ...looseCash] : transactions}
                today={today}
                language={language}
                onTap={() => (m.id === selected ? setEditing(m) : setOpenId(m.id))}
                onUseDefault={() => void makeDefault(m)}
              />
            );
          })}
        </div>
      )}

      {methods.length > 1 && (
        <p style={{ margin: '12px 16px 0', fontSize: 'var(--text-xs)', color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('set.walletHint')}</p>
      )}

      <DashedButton onClick={() => setCreating(true)}>{t('cards.newMethod')}</DashedButton>

      {(editing || creating) && (
        <PaymentMethodForm
          existing={editing}
          isDefault={!!editing && editing.id === defaultId}
          relatedTransactions={editing ? usageByMethod.get(editing.id) ?? 0 : 0}
          onSave={handleSave}
          onDelete={editing ? handleDelete : undefined}
          onCancel={() => { setEditing(null); setCreating(false); }}
        />
      )}
    </Screen>
  );
}

function WalletCard({ method: m, look, z, marginTop, open, isDefault, holder, transactions, today, language, onTap, onUseDefault }: {
  method: PaymentMethod;
  look: CardLook;
  z: number;
  marginTop: number;
  open: boolean;
  isDefault: boolean;
  holder: string;
  transactions: Transaction[];
  today: string;
  language: string;
  onTap: () => void;
  onUseDefault: () => void;
}) {
  const { t } = useLanguage();
  const [background, ink] = look;
  // Unpaid purchases up to today, this month's and older ones still owed (availableCredit.ts).
  const credit = m.type === 'credit'
    ? calculateAvailableCredit({ ...m, creditLimit: m.creditLimit ?? 0 }, transactions, today)
    : null;
  const usedPct = credit && credit.cupo > 0 ? Math.min(100, Math.max(0, (credit.used / credit.cupo) * 100)) : 0;
  const hasNetwork = m.type === 'debit' || m.type === 'credit';
  const isCash = m.type === 'cash';
  // Retiros passed to efectivo minus what was paid in cash (cashWallet.ts).
  const wallet = isCash ? cashInWallet(transactions, new Set([m.id]), today) : null;
  // Cash needs no sub-line: the bill says what it is.
  const sub = isCash ? '' : `${t(TYPE_LABEL[m.type])} · ${m.type === 'credit'
    ? (m.cutoffDay && m.paymentDay
      ? fill(t('methods.cycleShort'), { cutoff: ordinalDay(m.cutoffDay, language), payment: ordinalDay(m.paymentDay, language) })
      : '')
    : t(m.type === 'transfer' ? 'methods.subTransfer' : 'methods.subDebit')}`;
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };

  return (
    <div
      role="group"
      aria-label={m.name}
      data-open={open}
      onClick={onTap}
      style={{
        position: 'relative', zIndex: z, height: CARD_HEIGHT, marginTop, borderRadius: 20, padding: '16px 18px',
        boxSizing: 'border-box', background, color: ink, cursor: 'pointer', display: 'flex', flexDirection: 'column', overflow: 'hidden',
        boxShadow: '0 -8px 20px rgba(0,0,0,.28), inset 0 0 0 1px rgba(255,255,255,.14), inset 0 1px 0 rgba(255,255,255,.3)',
        transition: 'margin-top .35s cubic-bezier(.3,.8,.3,1)',
      }}
    >
      <span aria-hidden style={{ position: 'absolute', inset: 0, background: 'radial-gradient(120% 90% at 100% 0%,rgba(255,255,255,.2),transparent 55%)', pointerEvents: 'none' }} />
      {isCash && <CashBillArt ink={ink} />}
      <button
        type="button"
        aria-expanded={open}
        className="hit"
        style={{ all: 'unset', display: 'flex', alignItems: 'center', gap: 10, height: 28, flex: 'none', position: 'relative', cursor: 'pointer' }}
      >
        <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-17)', fontWeight: 600, letterSpacing: '.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</span>
        {isDefault && (
          <span style={{ fontSize: 'var(--fs-12)', fontWeight: 700, background: 'rgba(255,255,255,.16)', padding: '3px 8px', borderRadius: 8, flex: 'none' }}>
            {t('set.defaultTag')}
          </span>
        )}
        {/* Esencial (Wallet): the network sits on the strip that stays in sight. */}
        {hasNetwork && m.network && (
          <span style={{ display: 'flex', alignItems: 'center', flex: 'none' }}><CardNetworkLogo network={m.network} /></span>
        )}
      </button>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 8, position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          {sub && <span style={{ fontSize: 'var(--fs-13)', fontWeight: 600 }}>{sub}</span>}
          {open && !isDefault && (
            <button type="button" onClick={stop(onUseDefault)} className="hit" style={{
              height: 28, padding: '0 11px', borderRadius: 14, border: '1.5px solid currentColor', marginLeft: 'auto',
              // Over the bill's rosette the button keeps a backing so it reads.
              background: isCash ? 'rgba(11,61,38,.55)' : 'transparent',
              color: 'inherit', fontWeight: 700, fontSize: 'var(--fs-12)', cursor: 'pointer', flex: 'none', position: 'relative',
            }}>
              {/* 28 px to the eye, 44 px to the finger (audit C-7). */}
              <span aria-hidden style={{ position: 'absolute', inset: '-8px -4px' }} />
              {t('set.useAsDefault')}
            </button>
          )}
        </div>
        {credit && (
          <>
            {credit.cupo > 0 && <span aria-hidden style={{ display: 'block', height: 5, borderRadius: 3, background: 'rgba(255,255,255,.2)', overflow: 'hidden' }}>
              <span style={{ display: 'block', height: '100%', width: `${usedPct}%`, background: credit.available < 0 ? 'var(--danger)' : ink, borderRadius: 3 }} />
            </span>}
            <span className="figures" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-12)', fontWeight: 600 }}>
              <span>{fill(t('set.usedAmount'), { amount: formatMoney(credit.used) })}</span>
              <span>{credit.cupo > 0 ? fill(t('set.limitAmount'), { amount: formatMoney(credit.cupo) }) : t('methods.noLimit')}</span>
            </span>
          </>
        )}
        {wallet !== null && (
          <span data-testid="cash-in-wallet" className="figures" style={{ fontSize: 'var(--fs-13)', fontWeight: 700 }}>
            {fill(t('methods.inWallet'), { amount: formatMoney(wallet) })}
          </span>
        )}
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, minHeight: 30 }}>
          <span style={{ fontSize: 'var(--fs-13)', fontWeight: 700, letterSpacing: '.16em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{holder}</span>
          <span style={{ display: 'flex', alignItems: 'center', flex: 'none', opacity: 0.9 }}><Logo size={22} variant="dark" /></span>
        </div>
      </div>
    </div>
  );
}
