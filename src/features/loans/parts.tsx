/** Small pieces both the list and a loan's sheet use. */
import { loanSchedule, loanState, type LoanPlan } from '@/domain/loans/loans';
import { formatMoney } from '@/domain/money/format';
import type { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import type { Loan } from './types';

/** What a loan's row says under the name: when it's due, or that it's settled. */
export function loanStatusText(loan: Loan, state: ReturnType<typeof loanState>, t: ReturnType<typeof useT>): string {
  const lent = loan.direction === 'lent';
  if (state.over > 0) return fill(t(lent ? 'loans.overLent' : 'loans.overBorrowed'), { amount: formatMoney(state.over) });
  if (state.settled) return t('loans.settled');
  const next = loan.dueDate ? null : loanSchedule(loan, state.paid).find((c) => !c.done);
  if (next) return fill(t('loans.nextInstallment'), { date: dateLabel(next.date, t, 'long') });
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

/** "2 % mensual · 12 meses": how the loan was agreed. */
export function planLine(loan: Pick<Loan, 'rate' | 'rateKind' | 'months'>, t: ReturnType<typeof useT>): string {
  const parts: string[] = [];
  if (loan.rate) parts.push(fill(t(loan.rateKind === 'yearly' ? 'loans.rateLineYearly' : 'loans.rateLineMonthly'), { rate: formatRate(loan.rate) }));
  if (loan.months) parts.push(fill(t(loan.months === 1 ? 'loans.monthsLineOne' : 'loans.monthsLine'), { n: String(loan.months) }));
  return parts.join(' · ');
}

/** 2 → "2", 1.5 → "1,5" (the app's decimal comma). */
export function formatRate(rate: number): string {
  return String(Math.round(rate * 100) / 100).replace('.', ',');
}

/** Cuota, intereses and total, as a column of figures. Rate without term: only the monthly interest. */
export function PlanFigures({ plan, t }: { plan: LoanPlan; t: ReturnType<typeof useT> }) {
  const rows: Array<[string, number]> = plan.installment !== undefined
    ? [[t('loans.installment'), plan.installment], [t('loans.interest'), plan.interest ?? 0], [t('loans.totalPlan'), plan.total ?? 0]]
    : [[t('loans.monthlyInterest'), plan.monthlyInterest]];
  return (
    <div data-testid="loan-plan" className="divided" style={{ display: 'grid' }}>
      {rows.map(([label, value], i) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '10px 0', fontSize: 'var(--fs-15)' }}>
          <span style={{ color: i === rows.length - 1 && rows.length > 1 ? 'var(--text)' : 'var(--text-muted)' }}>{label}</span>
          <span className="figures" style={{ fontWeight: i === rows.length - 1 && rows.length > 1 ? 600 : 500 }}>{formatMoney(value)}</span>
        </div>
      ))}
    </div>
  );
}
