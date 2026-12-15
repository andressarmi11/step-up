/** Small pieces both the list and a loan's sheet use. */
import { loanState } from '@/domain/loans/loans';
import { formatMoney } from '@/domain/money/format';
import type { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import type { Loan } from './types';

/** What a loan's row says under the name: when it's due, or that it's settled. */
export function loanStatusText(loan: Loan, state: ReturnType<typeof loanState>, t: ReturnType<typeof useT>): string {
  const lent = loan.direction === 'lent';
  if (state.over > 0) return fill(t(lent ? 'loans.overLent' : 'loans.overBorrowed'), { amount: formatMoney(state.over) });
  if (state.settled) return t('loans.settled');
  return loan.dueDate ? fill(t(lent ? 'loans.dueLent' : 'loans.dueBorrowed'), { date: dateLabel(loan.dueDate, t, 'long') }) : t('loans.noDate');
}

/** Paid back so far. The figures say it in words beside it: the bar only repeats them. */
export function ProgressBar({ pct }: { pct: number }) {
  return (
    <span aria-hidden style={{ display: 'block', height: 4, borderRadius: 2, background: 'var(--surface-sunken)', marginTop: 4, overflow: 'hidden' }}>
      <span style={{ display: 'block', height: '100%', width: `${pct}%`, borderRadius: 2, background: 'var(--positive)' }} />
    </span>
  );
}
