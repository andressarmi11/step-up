import { useLanguage } from '@/i18n/language';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Screen } from '@/components/ui/Screen';
import { localRepository } from '@/data/local/localRepository';
import { db } from '@/data/db';
import { formatMoney } from '@/domain/money/format';
import { calculateAvailableCredit } from '@/domain/credit-card/availableCredit';
import type { PaymentMethod, Transaction } from '@/domain/types';
import { DashedButton, useSettingsBack } from '@/features/settings/ui';
import { showToast } from '@/components/ui/Toast';
import { CardNetworkLogo, NETWORK_LABEL, nextNetwork } from './CardNetworkLogo';
import { PaymentMethodForm } from './PaymentMethodForm';
import { todayISO } from '@/lib/todayISO';
import { fill } from '@/lib/dateLabels';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { EMPTY } from '@/lib/empty';
import type { TextKey } from '@/i18n/texts';

const TYPE_LABEL: Record<PaymentMethod['type'], TextKey> = {
  debit: 'methods.debit', credit: 'methods.credit', cash: 'methods.cash', transfer: 'methods.transfer',
};

/** Card finish per type (MONEDAS-Y-METODOS.md §2): background and ink. Credit cards alternate graphite/gold and wine. */
const DEBIT_LOOK = ['linear-gradient(135deg,#1B2A78 0%,#2F4FE0 60%,#5B7BFF 100%)', '#FFFFFF'] as const;
const CASH_LOOK = ['linear-gradient(135deg,#0B3D26 0%,#1B7F4A 100%)', '#E9FFF2'] as const;
const CREDIT_LOOKS = [
  ['linear-gradient(135deg,#0E0F13 0%,#2A2D38 100%)', '#F1DFAE'],
  ['linear-gradient(135deg,#3A1226 0%,#8C2F52 100%)', '#FFE6EE'],
] as const;

const CARD_HEIGHT = 216;
/** How much of a closed card the next one covers: 56px of its top stays in sight. */
const STACK_OVERLAP = -160;

/**
 * Métodos de pago as a wallet (MONEDAS-Y-METODOS.md §2): stacked cards that
 * each show their top strip; tapping one opens it and pushes the next one
 * down (350 ms), only one open at a time, the default one first. Tapping
 * the open card edits it. Debit, credit, cash in that order, never re-sorted
 * by which is open. No card number, expiry or CVV anywhere.
 */
const TYPE_ORDER = ['debit', 'credit', 'cash', 'transfer'];

/** "15" / "15th": the prototype's English writes the days as ordinals. */
function ordinalDay(day: number, language: string): string {
  if (language !== 'en') return String(day);
  const s = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th';
  return `${day}${s}`;
}

/** The Step up stepped S (logo 1c), in the card's ink with the amber step. */
function StepMark() {
  return (
    <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" style={{ flex: 'none' }}>
      <rect x="3" y="2" width="14" height="5" rx="2" fill="currentColor" />
      <rect x="3" y="2" width="5" height="12" rx="2" fill="currentColor" />
      <rect x="3" y="9.5" width="18" height="5" rx="2" fill="currentColor" />
      <rect x="16" y="9.5" width="5" height="12.5" rx="2" fill="currentColor" />
      <rect x="7" y="17" width="14" height="5" rx="2" fill="currentColor" />
      <rect x="18" y="2" width="3" height="5" rx="1.5" fill="#FFB340" />
    </svg>
  );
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
  const transactions = useLiveQuery(() => db.transactions.toArray(), []) ?? EMPTY;
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayISO();
  const defaultId = settings?.defaultPaymentMethodId ?? methods.find((m) => m.isDefault)?.id ?? null;
  // Starts on the default one; a deleted card falls back to it too.
  const selected = sortedMethods.some((m) => m.id === openId) ? openId : defaultId ?? sortedMethods[0]?.id ?? null;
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
    await localRepository.savePaymentMethod(method);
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
    await localRepository.saveSettings({ ...settings, defaultPaymentMethodId: m.id });
    showToast(fill(t('methods.nowDefault'), { name: m.name }));
  }

  async function handleDelete() {
    if (!editing) return;
    if (!(await confirmAction({
      tone: 'neg', title: fill(t('cf.deleteMethodTitle'), { name: editing.name }), body: t('cf.deleteMethodBody'),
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
            const look = m.type === 'credit' ? CREDIT_LOOKS[creditCount++ % 2]! : m.type === 'cash' ? CASH_LOOK : DEBIT_LOOK;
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
                transactions={transactions}
                today={today}
                language={language}
                onTap={() => (m.id === selected ? setEditing(m) : setOpenId(m.id))}
                onUseDefault={() => void makeDefault(m)}
                onNetwork={() => void localRepository.savePaymentMethod({ ...m, network: nextNetwork(m.network) })}
              />
            );
          })}
        </div>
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

function WalletCard({ method: m, look, z, marginTop, open, isDefault, holder, transactions, today, language, onTap, onUseDefault, onNetwork }: {
  method: PaymentMethod;
  look: readonly [string, string];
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
  onNetwork: () => void;
}) {
  const { t } = useLanguage();
  const [background, ink] = look;
  const credit = m.type === 'credit' ? calculateAvailableCredit(m, transactions, today) : null;
  const usedPct = credit && credit.cupo > 0 ? Math.min(100, Math.max(0, (credit.used / credit.cupo) * 100)) : 0;
  const hasNetwork = m.type === 'debit' || m.type === 'credit';
  const sub = `${t(TYPE_LABEL[m.type])} · ${m.type === 'credit'
    ? (m.cutoffDay && m.paymentDay
      ? fill(t('methods.cycleShort'), { cutoff: ordinalDay(m.cutoffDay, language), payment: ordinalDay(m.paymentDay, language) })
      : '')
    : t(m.type === 'cash' ? 'methods.subCash' : m.type === 'transfer' ? 'methods.subTransfer' : 'methods.subDebit')}`;
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };

  return (
    <div
      role="group"
      aria-label={m.name}
      data-open={open}
      onClick={onTap}
      style={{
        position: 'relative', zIndex: z, height: CARD_HEIGHT, marginTop, borderRadius: 22, padding: '16px 18px',
        boxSizing: 'border-box', background, color: ink, cursor: 'pointer', display: 'flex', flexDirection: 'column', overflow: 'hidden',
        boxShadow: '0 -8px 20px rgba(0,0,0,.28), inset 0 0 0 1px rgba(255,255,255,.14), inset 0 1px 0 rgba(255,255,255,.3)',
        transition: 'margin-top .35s cubic-bezier(.3,.8,.3,1)',
      }}
    >
      <span aria-hidden style={{ position: 'absolute', inset: 0, background: 'radial-gradient(120% 90% at 100% 0%,rgba(255,255,255,.2),transparent 55%)', pointerEvents: 'none' }} />
      <button
        type="button"
        aria-expanded={open}
        style={{ all: 'unset', display: 'flex', alignItems: 'center', gap: 10, height: 24, flex: 'none', position: 'relative', cursor: 'pointer' }}
      >
        <StepMark />
        <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 700, letterSpacing: '.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</span>
        {isDefault && (
          <span style={{ fontSize: 11, fontWeight: 700, background: 'rgba(255,255,255,.16)', padding: '3px 8px', borderRadius: 8, flex: 'none' }}>
            {t('set.defaultTag')}
          </span>
        )}
      </button>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 8, position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>{sub}</span>
          {open && !isDefault && (
            <button type="button" onClick={stop(onUseDefault)} style={{
              height: 28, padding: '0 11px', borderRadius: 14, border: '1.5px solid currentColor', background: 'transparent',
              color: 'inherit', fontWeight: 700, fontSize: 12, cursor: 'pointer', flex: 'none',
            }}>
              {t('set.useAsDefault')}
            </button>
          )}
        </div>
        {credit && (
          <>
            <span aria-hidden style={{ display: 'block', height: 5, borderRadius: 3, background: 'rgba(255,255,255,.2)', overflow: 'hidden' }}>
              <span style={{ display: 'block', height: '100%', width: `${usedPct}%`, background: credit.available < 0 ? '#FF7A70' : ink, borderRadius: 3 }} />
            </span>
            <span className="figures" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600 }}>
              <span>{fill(t('set.usedAmount'), { amount: formatMoney(credit.used) })}</span>
              <span>{fill(t('set.limitAmount'), { amount: formatMoney(credit.cupo) })}</span>
            </span>
          </>
        )}
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, minHeight: 30 }}>
          <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.16em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{holder}</span>
          {hasNetwork && open && (
            <button
              type="button"
              aria-label={fill(t('methods.changeNetwork'), { name: m.name })}
              title={m.network ? NETWORK_LABEL[m.network] : undefined}
              onClick={stop(onNetwork)}
              style={{ all: 'unset', display: 'flex', alignItems: 'center', flex: 'none', cursor: 'pointer' }}
            >
              {m.network ? <CardNetworkLogo network={m.network} /> : (
                <span style={{ height: 28, padding: '0 11px', borderRadius: 14, border: '1.5px dashed currentColor', display: 'flex', alignItems: 'center', fontWeight: 700, fontSize: 12 }}>
                  {t('methods.addNetwork')}
                </span>
              )}
            </button>
          )}
          {hasNetwork && !open && m.network && (
            <span style={{ display: 'flex', alignItems: 'center', flex: 'none' }}><CardNetworkLogo network={m.network} /></span>
          )}
        </div>
      </div>
    </div>
  );
}
