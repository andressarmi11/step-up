/**
 * Préstamos (docs/PRESTAMOS.md): Me deben / Debo, what's left of each, and a
 * sheet per loan with its payments. Reached from Inicio's row, Ajustes › Tu
 * plata and the ⋯ menus of Inicio and Movimientos.
 */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { BigAmount } from '@/components/ui/BigAmount';
import { useLoanRows, useLoans } from '@/data/local/loans';
import { loanState, sortLoans, totalLeft } from '@/domain/loans/loans';
import { formatMoney } from '@/domain/money/format';
import { Avatar } from '@/features/shared/ui';
import { useT } from '@/i18n/language';
import { card, mainButton } from '@/features/trips/ui';
import { LoanEditSheet } from './LoanEditSheet';
import { LoanSheet } from './LoanSheet';
import { ProgressBar, loanStatusText } from './parts';
import type { Loan, LoanDirection } from './types';

export function LoansScreen() {
  const t = useT();
  const params = useSearchParams()[0];
  const fromSettings = params.get('desde') === 'ajustes';
  const loans = useLoans();
  const rows = useLoanRows();
  const [tab, setTab] = useState<LoanDirection>(params.get('ver') === 'debo' ? 'borrowed' : 'lent');
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const list = useMemo(() => sortLoans((loans ?? []).filter((l) => l.direction === tab), rows), [loans, rows, tab]);
  const total = useMemo(() => totalLeft(loans ?? [], rows, tab), [loans, rows, tab]);
  const open = loans?.find((l) => l.id === openId) ?? null;
  const lent = tab === 'lent';

  return (
    <Screen
      title={t('loans.title')}
      subtitle={t('loans.subtitle')}
      back={fromSettings ? { label: t('nav.settings'), to: '/ajustes' } : { label: t('nav.home'), to: '/' }}
    >
      <div data-testid="loans-screen" style={{ display: 'grid', gap: 16 }}>
        <Segmented
          label={t('loans.kind')}
          value={tab}
          onChange={setTab}
          options={[{ value: 'lent', label: t('loans.lent') }, { value: 'borrowed', label: t('loans.borrowed') }]}
        />
        {loans !== undefined && (list.length === 0 ? (
          <EmptyState title={t(lent ? 'loans.emptyLent' : 'loans.emptyBorrowed')} body={t('loans.emptyBody')} />
        ) : (<>
          <div style={{ display: 'grid', justifyItems: 'center', gap: 4, padding: '4px 0' }}>
            <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t(lent ? 'loans.totalLent' : 'loans.totalBorrowed')}</span>
            <span data-testid="loans-total"><BigAmount value={total} size={44} /></span>
          </div>
          <div style={{ ...card, padding: 0, overflow: 'hidden' }} className="divided">
            {list.map((loan) => <LoanRow key={loan.id} loan={loan} rows={rows} onOpen={() => setOpenId(loan.id)} />)}
          </div>
        </>))}
        <button type="button" onClick={() => setCreating(true)} style={mainButton}>{t('loans.new')}</button>
        <p style={{ margin: 0, padding: '0 4px', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('loans.rule')}</p>
      </div>
      {open && <LoanSheet loan={open} rows={rows} onClose={() => setOpenId(null)} />}
      {creating && <LoanEditSheet loan={null} direction={tab} rows={rows} onClose={() => setCreating(false)} />}
    </Screen>
  );
}

function LoanRow({ loan, rows, onOpen }: { loan: Loan; rows: ReturnType<typeof useLoanRows>; onOpen: () => void }) {
  const t = useT();
  const s = loanState(loan, rows);
  const pct = Math.min(100, Math.round((s.paid / loan.amount) * 100));
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="loan-row"
      className="row-hover"
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 64,
        background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--text)', font: 'inherit',
        opacity: s.settled ? 0.6 : 1,
      }}
    >
      <Avatar name={loan.person} color={loan.direction === 'lent' ? 'var(--positive-text)' : 'var(--warning-text)'} size={40} />
      <span style={{ flex: 1, minWidth: 0, display: 'grid', gap: 2 }}>
        <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{loan.person}</span>
          <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 600, flex: 'none' }}>{formatMoney(s.left)}</span>
        </span>
        <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{loanStatusText(loan, s, t)}</span>
        <ProgressBar pct={pct} />
      </span>
    </button>
  );
}
