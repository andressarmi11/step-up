import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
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
 * "Ajuste" in Movimientos (domain/reconcile/reconcile.ts). Cards have their
 * own screen (Tarjeta), so only accounts and cash are here.
 */
export function ReconcileScreen() {
  const t = useT();
  const back = useSettingsBack();
  const methods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  const transactions = useLiveQuery(() => db.transactions.toArray(), []) ?? EMPTY;
  const [marks, setMarks] = useState(readMarks);
  const accounts = methods.filter((m) => m.type !== 'credit');

  async function square(method: PaymentMethod, real: number) {
    const today = todayISO();
    const now = nowISO();
    const { diff } = reconcile(transactions, method.id, marks[method.id] ?? null, real, today);
    let adjust: Transaction | null = null;
    if (diff !== 0) {
      adjust = {
        id: crypto.randomUUID(), type: diff > 0 ? 'income' : 'expense', concept: t('reconcile.concept'),
        amount: Math.abs(diff), date: today, categoryId: null, paymentMethodId: method.id, status: 'paid',
        quincenaKey: null, notes: t('reconcile.note'), createdAt: now, updatedAt: now,
      };
      await localRepository.saveTransaction(adjust);
    }
    const previous = marks[method.id] ?? null;
    const mark: ReconcileMark = { date: today, at: now, balance: real, ...(adjust ? { adjustId: adjust.id } : {}) };
    writeMark(method.id, mark);
    setMarks(readMarks());
    const message = !previous ? fill(t('reconcile.first'), { amount: formatMoney(real) })
      : diff === 0 ? t('reconcile.exact')
      : fill(t(diff > 0 ? 'reconcile.adjustUp' : 'reconcile.adjustDown'), { amount: formatMoney(Math.abs(diff)) });
    // Deshacer puts back the previous cuadre and deletes the Ajuste.
    showToast(message, () => {
      writeMark(method.id, previous);
      setMarks(readMarks());
      if (adjust) void localRepository.deleteTransaction(adjust.id);
    });
  }

  return (
    <Screen title={t('reconcile.title')} subtitle={t('reconcile.subtitle')} back={back}>
      {accounts.length === 0 && <p style={{ color: 'var(--text-muted)' }}>{t('reconcile.noAccounts')}</p>}
      {accounts.map((m) => (
        <AccountRow key={m.id} method={m} mark={marks[m.id] ?? null} transactions={transactions} onSquare={square} />
      ))}
    </Screen>
  );
}

function AccountRow({ method, mark, transactions, onSquare }: {
  method: PaymentMethod;
  mark: ReconcileMark | null;
  transactions: readonly Transaction[];
  onSquare: (m: PaymentMethod, real: number) => Promise<void>;
}) {
  const t = useT();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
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
            disabled={real === null || busy}
            onClick={() => { setBusy(true); void onSquare(method, real!).finally(() => { setBusy(false); setText(''); }); }}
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
              : fill(t('reconcile.preview'), { expected: formatMoney(preview.expected), diff: `${preview.diff > 0 ? '+' : '−'} ${formatMoney(Math.abs(preview.diff))}` })}
          </p>
        )}
      </div>
    </SettingsGroup>
  );
}
