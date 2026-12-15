/**
 * One loan (PRESTAMOS.md): what's left, the payments, a field to write the
 * next one, the WhatsApp reminder (Me deben only), edit and delete.
 */
import { useState } from 'react';
import { BigAmount } from '@/components/ui/BigAmount';
import { showToast } from '@/components/ui/Toast';
import { addLoanPayment } from '@/data/local/loans';
import { loanPayments, loanState, whatsappLink } from '@/domain/loans/loans';
import { formatMoney, groupTyped, parseMoney } from '@/domain/money/format';
import type { Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { runSafe } from '@/lib/runSafe';
import { todayISO } from '@/lib/todayISO';
import { TripSheetFrame, card, input, pill } from '@/features/trips/ui';
import { LoanEditSheet } from './LoanEditSheet';
import { ProgressBar, loanStatusText } from './parts';
import type { Loan } from './types';

export function LoanSheet({ loan, rows, onClose }: { loan: Loan; rows: Transaction[]; onClose: () => void }) {
  const t = useT();
  const [amount, setAmount] = useState('');
  const [editing, setEditing] = useState(false);
  const lent = loan.direction === 'lent';
  const s = loanState(loan, rows);
  const typed = parseMoney(amount) ?? 0;
  const tooMuch = typed > s.left;
  const canPay = typed > 0 && !tooMuch;
  const payments = loanPayments(loan, rows);
  const pct = Math.min(100, Math.round((s.paid / loan.amount) * 100));

  async function pay() {
    if (!canPay) return;
    haptic('medium');
    const concept = fill(t(lent ? 'loans.conceptPayLent' : 'loans.conceptPayBorrowed'), { name: loan.person });
    if (!(await runSafe(() => addLoanPayment(loan, typed, todayISO(), concept).then(() => true)))) return;
    setAmount('');
    showToast(t(typed === s.left ? 'loans.settledToast' : 'loans.paymentSaved'));
  }

  function remind() {
    const vars = { name: loan.person, amount: formatMoney(s.left), date: dateLabel(loan.date, t, 'long'), due: loan.dueDate ? dateLabel(loan.dueDate, t, 'long') : '' };
    window.open(whatsappLink(fill(t(loan.dueDate ? 'loans.remindTextDue' : 'loans.remindText'), vars)), '_blank', 'noopener');
  }

  if (editing) return <LoanEditSheet loan={loan} direction={loan.direction} rows={rows} onClose={() => setEditing(false)} onDeleted={onClose} />;

  return (
    <TripSheetFrame label={loan.person} onClose={onClose}>
      <div data-testid="loan-sheet" style={{ display: 'grid', justifyItems: 'center', gap: 4, marginBottom: 16, textAlign: 'center' }}>
        <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t(lent ? 'loans.leftLent' : 'loans.leftBorrowed')}</span>
        <span data-testid="loan-left"><BigAmount value={s.left} size={40} /></span>
        <span style={{ width: '100%' }}><ProgressBar pct={pct} /></span>
        <span className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
          {fill(t(lent ? 'loans.ofLent' : 'loans.ofBorrowed'), { paid: formatMoney(s.paid), total: formatMoney(loan.amount), date: dateLabel(loan.date, t, 'long') })}
        </span>
        <span style={{ fontSize: 'var(--fs-13)', color: s.settled ? 'var(--positive-text)' : 'var(--text-muted)', fontWeight: s.settled ? 600 : 400 }}>{loanStatusText(loan, s, t)}</span>
      </div>

      {!s.settled && (<>
        <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 8px 8px 16px', marginBottom: tooMuch ? 6 : 12, background: 'var(--surface-sunken)' }}>
          <span style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-15)' }}>{t('loans.payment')}</span>
          <input
            value={groupTyped(amount)}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 12))}
            inputMode="numeric" placeholder={formatMoney(s.left)} aria-label={t('loans.payment')} className="figures"
            style={{ ...input, flex: 1, border: 'none', background: 'none', textAlign: 'right', padding: 0 }}
          />
          <button type="button" disabled={!canPay} onClick={() => void pay()}
            style={{ ...pill, height: 40, padding: '0 16px', border: 'none', background: 'var(--action)', color: 'var(--on-action)', opacity: canPay ? 1 : 0.4, flex: 'none' }}>
            {t(lent ? 'loans.received' : 'loans.paid')}
          </button>
        </div>
        {tooMuch && (
          <p style={{ margin: '0 0 12px', fontSize: 'var(--fs-13)', color: 'var(--warning-text)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {fill(t('loans.tooMuch'), { amount: formatMoney(s.left) })}
            <button type="button" onClick={() => setAmount(String(s.left))} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer' }}>
              {fill(t('loans.payRest'), { amount: formatMoney(s.left) })}
            </button>
          </p>
        )}
        {lent && (
          <button type="button" onClick={remind} style={{ ...pill, width: '100%', border: 'none', background: 'var(--whatsapp)', color: 'var(--on-whatsapp)', marginBottom: 16 }}>
            {t('loans.remind')}
          </button>
        )}
      </>)}

      <h3 style={{ margin: '0 0 8px', fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--text-muted)' }}>{t('loans.history')}</h3>
      <div style={{ ...card, padding: '0 16px', marginBottom: 12 }} className="divided">
        {payments.map((p) => (
          <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '12px 0', fontSize: 'var(--fs-15)' }}>
            <span style={{ display: 'grid' }}>
              <span>{t('loans.payment')}</span>
              <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{dateLabel(p.date, t)}</span>
            </span>
            <span className="figures" style={{ fontWeight: 600, color: lent ? 'var(--positive-text)' : 'var(--text)' }}>{`${lent ? '+' : '−'}${formatMoney(p.amount)}`}</span>
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '12px 0', fontSize: 'var(--fs-15)' }}>
          <span style={{ display: 'grid' }}>
            <span>{t(lent ? 'loans.loanLent' : 'loans.loanBorrowed')}</span>
            <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{dateLabel(loan.date, t)}</span>
          </span>
          <span className="figures" style={{ fontWeight: 600 }}>{formatMoney(loan.amount)}</span>
        </div>
      </div>
      {loan.note && <p style={{ margin: '0 0 12px', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', overflowWrap: 'anywhere' }}>{loan.note}</p>}
      <button type="button" onClick={() => setEditing(true)} style={{ ...pill, width: '100%' }}>{t('loans.editTitle')}</button>
    </TripSheetFrame>
  );
}
