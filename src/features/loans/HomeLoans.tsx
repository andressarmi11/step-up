import { IconUserDollar } from '@tabler/icons-react';
import { useNavigate } from 'react-router-dom';
import { useLoanRows, useLoans } from '@/data/local/loans';
import { loanState, sortLoans, totalLeft } from '@/domain/loans/loans';
import { formatMoney } from '@/domain/money/format';
import { Row } from '@/features/forecast/HomeTools';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';

/**
 * Inicio (PRESTAMOS.md): one quiet row under ¿Me alcanza? while a loan is
 * open, "Te deben $X", "Debes $X" or both; under it, the one due soonest.
 * Nothing when every loan is settled.
 */
export function HomeLoans() {
  const t = useT();
  const navigate = useNavigate();
  const loans = useLoans();
  const rows = useLoanRows();
  if (!loans?.length) return null;
  const open = sortLoans(loans, rows).filter((l) => !loanState(l, rows).settled);
  if (open.length === 0) return null;
  const lent = totalLeft(loans, rows, 'lent');
  const borrowed = totalLeft(loans, rows, 'borrowed');
  const title = lent && borrowed
    ? fill(t('loans.rowBoth'), { lent: formatMoney(lent), borrowed: formatMoney(borrowed) })
    : fill(t(lent ? 'loans.rowLent' : 'loans.rowBorrowed'), { amount: formatMoney(lent || borrowed) });
  const next = open[0]!;
  const sub = next.dueDate
    ? fill(t('loans.rowSubDue'), { name: next.person, date: dateLabel(next.dueDate, t) })
    : fill(t('loans.rowSub'), { n: open.length });
  return (
    <section aria-label={t('loans.title')} style={{ background: 'var(--surface)', borderRadius: 'var(--radius-card)', overflow: 'hidden' }}>
      <Row
        testId="home-loans"
        icon={<IconUserDollar size={20} stroke={1.8} />}
        title={title}
        sub={sub}
        onClick={() => navigate(lent || !borrowed ? '/prestamos' : '/prestamos?ver=debo')}
      />
    </section>
  );
}
