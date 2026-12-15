/**
 * "Nuevo préstamo" / "Editar préstamo" (PRESTAMOS.md): who, how much, when,
 * when it's due and, only when creating, whether the money left or came into
 * yours (then it's written as a movement). A loan from before this pay period
 * was already in the balance: that switch starts off (mesa 2026-12-15, F4).
 */
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { Segmented } from '@/components/ui/Segmented';
import { showToast } from '@/components/ui/Toast';
import { DEFAULT_SETTINGS, localRepository } from '@/data/local/localRepository';
import { deleteLoan, saveLoan } from '@/data/local/loans';
import { loanPlan, loanState } from '@/domain/loans/loans';
import { PocketChips, usePocketEntries } from '@/features/pockets/entries';
import { formatMoney, groupTyped, parseMoney } from '@/domain/money/format';
import { calculatePeriod, payDaysOf } from '@/domain/period/period';
import type { Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { runSafe } from '@/lib/runSafe';
import { todayISO } from '@/lib/todayISO';
import { DateInput, Field, SwitchRow, TripSheetFrame, input, mainButton, pill } from '@/features/trips/ui';
import { PlanFigures, formatRate } from './parts';
import type { Loan, LoanBackTo, LoanDirection, LoanRateKind } from './types';

/** "2,5" or "2.5" → 2.5; empty → undefined. At most two decimals. */
export function parseRate(s: string): number | undefined {
  const n = Number(s.replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
}

export function LoanEditSheet({ loan, direction: initial, rows, onClose, onDeleted }: {
  loan: Loan | null; direction: LoanDirection; rows: Transaction[]; onClose: () => void; onDeleted?: () => void;
}) {
  const t = useT();
  const today = todayISO();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const periodStart = calculatePeriod(today, payDaysOf(settings)).start;
  const paid = loan ? loanState(loan, rows).paid : 0;
  const [direction, setDirection] = useState<LoanDirection>(loan?.direction ?? initial);
  const [person, setPerson] = useState(loan?.person ?? '');
  const [amount, setAmount] = useState(loan ? String(loan.amount) : '');
  const [date, setDate] = useState(loan?.date ?? today);
  const [due, setDue] = useState<string | null>(loan?.dueDate ?? null);
  const [note, setNote] = useState(loan?.note ?? '');
  const [moveTouched, setMoveTouched] = useState<boolean | null>(null);
  const [rate, setRate] = useState(loan?.rate ? formatRate(loan.rate) : '');
  const [rateKind, setRateKind] = useState<LoanRateKind>(loan?.rateKind ?? 'monthly');
  const [months, setMonths] = useState(loan?.months ? String(loan.months) : '');
  const [source, setSource] = useState<'balance' | 'pocket'>('balance');
  const { entries } = usePocketEntries();
  const [pocketId, setPocketId] = useState<string | null>(null);
  const [backTo, setBackTo] = useState<LoanBackTo>(loan?.backTo ?? 'ask');
  const old = date < periodStart;
  const moveMoney = moveTouched ?? !old;
  const lent = direction === 'lent';
  const value = parseMoney(amount) ?? 0;
  const rateN = parseRate(rate);
  const rateBad = rate.trim() !== '' && (rateN === undefined || rateN > 100);
  const monthsN = Number(months) || undefined;
  const plan = value > 0 && !rateBad ? loanPlan({ amount: value, rate: rateN, rateKind, months: monthsN }) : null;
  const total = plan?.total ?? value;
  const belowPaid = loan !== null && value > 0 && total < paid;
  // Lending from a pocket: only Me deben, only when creating, never more than the pocket holds.
  const fromPocket = !loan && lent && moveMoney && source === 'pocket';
  const pocketBalance = entries.find((e) => e.id === pocketId)?.balance ?? 0;
  const pocketShort = fromPocket && value > pocketBalance;
  const ok = person.trim().length > 0 && value > 0 && !belowPaid && !rateBad && !pocketShort && (!due || due >= date);

  async function save() {
    if (!ok) return;
    haptic('medium');
    const name = person.trim().slice(0, 60);
    const saved = await runSafe(() => saveLoan({
      id: loan?.id ?? crypto.randomUUID(),
      direction, person: name, amount: value, date,
      ...(due ? { dueDate: due } : {}),
      ...(note.trim() ? { note: note.trim().slice(0, 120) } : {}),
      ...(rateN ? { rate: rateN, rateKind } : {}),
      ...(monthsN ? { months: monthsN } : {}),
      ...(fromPocket ? { pocketId, backTo } : loan && loan.pocketId !== undefined ? { pocketId: loan.pocketId, backTo } : {}),
      ...(loan ? { createdAt: loan.createdAt } : {}),
    }, {
      moveMoney: !loan && moveMoney,
      concept: fill(t(lent ? 'loans.conceptOutLent' : 'loans.conceptOutBorrowed'), { name }),
    }).then(() => true));
    if (!saved) return;
    showToast(t(loan ? 'loans.saved' : 'loans.created'));
    onClose();
  }

  async function remove() {
    if (!loan) return;
    const yes = await confirmAction({
      tone: 'neg',
      title: fill(t('loans.deleteTitle'), { name: loan.person }),
      body: t('loans.deleteBody'),
      confirmLabel: t('loans.delete'),
    });
    if (!yes) return;
    if (!(await runSafe(() => deleteLoan(loan.id).then(() => true)))) return;
    showToast(t('loans.deleted'));
    onClose();
    onDeleted?.();
  }

  return (
    <TripSheetFrame label={t(loan ? 'loans.editTitle' : 'loans.newTitle')} onClose={onClose}>
      {/* The way round can't change once payments exist: they'd turn into the wrong kind. */}
      {(!loan || paid === 0) && (
        <Field label={t('loans.kind')}>
          <Segmented
            label={t('loans.kind')}
            value={direction}
            onChange={setDirection}
            options={[{ value: 'lent', label: t('loans.lent') }, { value: 'borrowed', label: t('loans.borrowed') }]}
          />
        </Field>
      )}
      <Field label={t('loans.person')}>
        <input value={person} onChange={(e) => setPerson(e.target.value)} placeholder={t('loans.personPh')} aria-label={t('loans.person')} maxLength={60} autoCapitalize="words" style={input} />
      </Field>
      <Field label={t('loans.amount')}>
        <input
          value={groupTyped(amount)}
          onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 12))}
          placeholder="200.000" inputMode="numeric" aria-label={t('loans.amount')} className="figures" style={input}
        />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', columnGap: 10 }}>
        <Field label={t('loans.rate')}>
          <span style={{ position: 'relative', display: 'block' }}>
            <input
              value={rate}
              onChange={(e) => setRate(e.target.value.replace(/[^\d.,]/g, '').slice(0, 6))}
              placeholder="2" inputMode="decimal" aria-label={t('loans.rate')} className="figures" style={{ ...input, paddingRight: 32 }}
            />
            <span aria-hidden style={{ position: 'absolute', right: 12, top: 0, bottom: 0, display: 'grid', placeItems: 'center', color: 'var(--text-muted)', fontSize: 'var(--fs-15)' }}>%</span>
          </span>
        </Field>
        <Field label={t('loans.months')}>
          <input
            value={months}
            onChange={(e) => setMonths(String(Math.min(360, Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 0) || ''))}
            placeholder="12" inputMode="numeric" aria-label={t('loans.months')} className="figures" style={input}
          />
        </Field>
      </div>
      {rate.trim() !== '' && (
        <div style={{ marginBottom: 12 }}>
          <Segmented
            label={t('loans.rateKind')}
            value={rateKind}
            onChange={setRateKind}
            size="s"
            options={[{ value: 'monthly', label: t('loans.rateMonthly') }, { value: 'yearly', label: t('loans.rateYearly') }]}
          />
        </div>
      )}
      {rateBad && <p style={{ margin: '-6px 0 10px', fontSize: 'var(--fs-12)', color: 'var(--danger-text)' }}>{t('loans.rateBad')}</p>}
      {plan && (
        <div style={{ marginBottom: 12, padding: '2px 14px', borderRadius: 14, background: 'var(--surface-sunken)' }}>
          <PlanFigures plan={plan} t={t} />
          <p style={{ margin: '0 0 10px', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
            {t(plan.installment === undefined ? 'loans.rateOnlyHint' : 'loans.planHint')}
          </p>
        </div>
      )}
      {belowPaid && <p style={{ margin: '-6px 0 10px', fontSize: 'var(--fs-12)', color: 'var(--danger-text)' }}>{fill(t('loans.belowPaid'), { amount: formatMoney(paid) })}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', columnGap: 10 }}>
        <Field label={t('loans.date')}>
          <DateInput value={date} onChange={(v) => { setDate(v); if (due && due < v) setDue(v); }} label={t('loans.date')} />
        </Field>
        {due !== null && (
          <Field label={t('loans.due')}>
            <DateInput value={due} min={date} onChange={setDue} label={t('loans.due')} />
          </Field>
        )}
      </div>
      <button type="button" onClick={() => setDue(due === null ? (date > today ? date : today) : null)}
        style={{ background: 'none', border: 'none', padding: '2px 0', margin: '0 0 14px', color: 'var(--q10-text)', fontSize: 'var(--fs-15)', fontWeight: 600, cursor: 'pointer' }}>
        {t(due === null ? 'loans.addDue' : 'loans.removeDue')}
      </button>
      <Field label={t('loans.note')}>
        <input value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('loans.note')} maxLength={120} style={input} />
      </Field>
      <p style={{ margin: '-6px 0 12px', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('loans.noteHint')}</p>
      {!loan && (<>
        <SwitchRow
          on={moveMoney}
          onChange={setMoveTouched}
          title={t(lent ? 'loans.moveLent' : 'loans.moveBorrowed')}
          hint={old && !moveMoney ? t('loans.moveOld') : t(!lent ? 'loans.moveBorrowedHint' : fromPocket ? 'loans.movePocketHint' : 'loans.moveLentHint')}
        />
        {lent && moveMoney && entries.some((e) => e.balance > 0) && (<>
          <Field label={t('loans.source')}>
            <Segmented
              label={t('loans.source')}
              value={source}
              onChange={setSource}
              options={[{ value: 'balance', label: t('trips.sourceBalance') }, { value: 'pocket', label: t('trips.sourcePocket') }]}
            />
          </Field>
          {source === 'pocket' && (
            <div style={{ marginBottom: pocketShort ? 6 : 12, minWidth: 0 }}>
              <PocketChips
                entries={entries.map((e) => ({ ...e, name: `${e.name} · ${formatMoney(e.balance)}` }))}
                value={pocketId}
                onChange={setPocketId}
                label={t('trips.sourcePocket')}
              />
            </div>
          )}
          {pocketShort && <p style={{ margin: '0 0 12px', fontSize: 'var(--fs-12)', color: 'var(--danger-text)' }}>{fill(t('loans.pocketShort'), { amount: formatMoney(pocketBalance) })}</p>}
          {source === 'pocket' && <BackToField value={backTo} onChange={setBackTo} t={t} />}
        </>)}
      </>)}
      {loan && loan.pocketId !== undefined && loan.direction === 'lent' && <BackToField value={backTo} onChange={setBackTo} t={t} />}
      <button type="button" disabled={!ok} onClick={() => void save()} style={{ ...mainButton, opacity: ok ? 1 : 0.4 }}>
        {t(loan ? 'action.save' : 'loans.create')}
      </button>
      {loan && (
        <button type="button" onClick={() => void remove()} style={{ ...pill, width: '100%', border: 'none', marginTop: 6, color: 'var(--danger-text)' }}>
          {t('loans.delete')}
        </button>
      )}
    </TripSheetFrame>
  );
}

/** Where payments back go, for a loan lent from a pocket. */
function BackToField({ value, onChange, t }: { value: LoanBackTo; onChange: (v: LoanBackTo) => void; t: ReturnType<typeof useT> }) {
  return (
    <Field label={t('loans.backTo')}>
      <Segmented
        label={t('loans.backTo')}
        value={value}
        onChange={onChange}
        options={[
          { value: 'ask', label: t('loans.backAsk') },
          { value: 'pocket', label: t('loans.backPocket') },
          { value: 'balance', label: t('loans.backBalance') },
        ]}
      />
    </Field>
  );
}
