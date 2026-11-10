import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { showToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { formatMoney, groupTyped, parseMoney } from '@/domain/money/format';
import { reconcile, type ReconcileMark } from '@/domain/reconcile/reconcile';
import type { PaymentMethod, Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { EMPTY } from '@/lib/empty';
import { nowISO, todayISO } from '@/lib/todayISO';
import { SettingsGroup, useSettingsBack } from '@/features/settings/ui';
import { readMarks, writeMark } from './marks';

/**
 * Cuadre con el banco (auditoría 1.3.0, propuesta 6): "¿Cuánto tienes hoy en
 * Bancolombia?". The difference with what the app expects becomes a visible
 * balance FROM TODAY: nothing is added to Movimientos (domain/reconcile/reconcile.ts).
 * Cards have their own screen (Tarjeta), so only accounts and cash are here.
 */
export function ReconcileScreen() {
  const t = useT();
  const back = useSettingsBack();
  const methods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  const transactions = useLiveQuery(() => db.transactions.toArray(), []) ?? EMPTY;
  const [marks, setMarks] = useState(readMarks);
  const accounts = methods.filter((m) => m.type !== 'credit');

  /** Option A (Root, 2026-11-10): what you type is your balance from today. No Ajuste is created. */
  function square(method: PaymentMethod, real: number) {
    const today = todayISO();
    const previous = marks[method.id] ?? null;
    writeMark(method.id, { date: today, at: nowISO(), balance: real });
    setMarks(readMarks());
    // Deshacer puts back the previous saldo.
    showToast(fill(t('reconcile.saved'), { amount: formatMoney(real) }), () => {
      writeMark(method.id, previous);
      setMarks(readMarks());
    });
  }

  // Money still on its way in: the usual reason the app's number is off.
  const today = todayISO();
  const waiting = transactions
    .filter((x) => x.type === 'income' && x.status === 'pending' && x.date <= today && !x.savingsOut)
    .sort((x, y) => x.date.localeCompare(y.date))
    .slice(0, 5);

  async function received(tx: Transaction) {
    await localRepository.saveTransaction({ ...tx, status: 'paid', updatedAt: nowISO() });
    showToast(t('cf.receivedOne'), () => { void localRepository.saveTransaction({ ...tx, updatedAt: nowISO() }); });
  }

  return (
    <Screen title={t('reconcile.title')} subtitle={t('reconcile.subtitle')} back={back}>
      {accounts.length === 0 && <p style={{ color: 'var(--text-muted)' }}>{t('reconcile.noAccounts')}</p>}
      {accounts.map((m) => (
        <AccountRow key={m.id} method={m} mark={marks[m.id] ?? null} transactions={transactions} onSquare={square} />
      ))}
      {accounts.length > 0 && waiting.length > 0 && (
        <SettingsGroup title={t('reconcile.missing')} note={t('reconcile.missingNote')}>
          {waiting.map((tx) => (
            <div key={tx.id} style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 'var(--text-md)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept}</span>
                <span className="figures" style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>{formatMoney(tx.amount)} · {dateLabel(tx.date, t)}</span>
              </span>
              <Button variant="secondary" onClick={() => void received(tx)}>{t('reconcile.received')}</Button>
            </div>
          ))}
        </SettingsGroup>
      )}
    </Screen>
  );
}

function AccountRow({ method, mark, transactions, onSquare }: {
  method: PaymentMethod;
  mark: ReconcileMark | null;
  transactions: readonly Transaction[];
  onSquare: (m: PaymentMethod, real: number) => void;
}) {
  const t = useT();
  const [text, setText] = useState('');
  const real = parseMoney(text);
  const preview = real !== null && mark ? reconcile(transactions, method.id, mark, real, todayISO()) : null;
  const id = `reconcile-${method.id}`;
  return (
    <SettingsGroup
      title={method.name}
      note={mark
        ? fill(t('reconcile.last'), { date: dateLabel(mark.date, t), amount: formatMoney(mark.balance) })
        : t('reconcile.never')}
    >
      <div style={{ padding: '12px 14px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
        <label htmlFor={id} style={{ fontSize: 'var(--text-md)' }}>{fill(t('reconcile.question'), { name: method.name })}</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            id={id}
            data-testid={id}
            inputMode="numeric"
            value={text}
            onChange={(e) => setText(groupTyped(e.target.value))}
            size={1}
            style={{ flex: 1, minWidth: 0, width: '100%', height: 46, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'var(--surface)', color: 'var(--text)', padding: '0 12px', fontSize: 17, fontFamily: 'inherit' }}
          />
          <button
            type="button"
            disabled={real === null}
            onClick={() => { onSquare(method, real!); setText(''); }}
            style={{
              flex: 'none', height: 46, padding: '0 18px', borderRadius: 999, border: 'none', fontWeight: 600, fontSize: 'var(--text-md)', cursor: 'pointer',
              background: real === null ? 'var(--surface-sunken)' : 'var(--q10)', color: real === null ? 'var(--text-faint)' : 'var(--on-accent)',
            }}
          >
            {t('reconcile.button')}
          </button>
        </div>
        {preview && preview.expected !== null && (
          <p role="status" className="figures" style={{ margin: 0, fontSize: 'var(--text-sm)', color: preview.diff === 0 ? 'var(--positive-text)' : 'var(--text-muted)', lineHeight: 1.4 }}>
            {preview.diff === 0
              ? t('reconcile.previewExact')
              : fill(t('reconcile.preview'), { expected: formatMoney(preview.expected), real: formatMoney(real!) })}
          </p>
        )}
      </div>
    </SettingsGroup>
  );
}
