/**
 * "Nuevo viaje" / "Editar viaje" (VIAJES.md): name, dates, an optional
 * budget, and where the money comes from: Mi disponible, or a pocket (all of
 * it or an amount). Nothing moves on saving: each expense takes from the
 * pocket when it's recorded.
 */
import { useState } from 'react';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { Segmented } from '@/components/ui/Segmented';
import { showToast } from '@/components/ui/Toast';
import { deleteTrip, saveTrip } from '@/data/local/trips';
import { formatMoney, groupTyped, parseMoney } from '@/domain/money/format';
import { PocketChips, usePocketEntries } from '@/features/pockets/PocketsSheet';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { todayISO } from '@/lib/todayISO';
import { runSafe } from '@/lib/runSafe';
import type { Trip } from './types';
import { Field, SwitchRow, TripSheetFrame, input, mainButton, pill } from './ui';

export function TripSheet({ trip, onClose, onDeleted }: { trip: Trip | null; onClose: () => void; onDeleted?: () => void }) {
  const t = useT();
  const today = todayISO();
  const { entries } = usePocketEntries();
  const [name, setName] = useState(trip?.name ?? '');
  const [from, setFrom] = useState(trip?.startDate ?? today);
  const [to, setTo] = useState(trip?.endDate ?? today);
  const [budget, setBudget] = useState(trip?.budget ? String(trip.budget) : '');
  const [showBudget, setShowBudget] = useState(Boolean(trip?.budget));
  const [source, setSource] = useState<'balance' | 'pocket'>(trip?.fund ? 'pocket' : 'balance');
  const firstWithMoney = entries.find((e) => e.balance > 0)?.id ?? null;
  const [pocketId, setPocketId] = useState<string | null>(trip?.fund ? trip.fund.pocketId : firstWithMoney);
  const [all, setAll] = useState(trip?.fund ? trip.fund.amount === null : false);
  const [amount, setAmount] = useState(trip?.fund?.amount ? String(trip.fund.amount) : '');
  const [autoTag, setAutoTag] = useState(trip?.autoTag ?? true);

  const pocket = entries.find((e) => e.id === pocketId) ?? entries[entries.length - 1]!;
  const fundAmount = all ? null : parseMoney(amount) ?? 0;
  const hasSavings = entries.some((e) => e.balance > 0);
  const badDates = to < from;
  const badFund = source === 'pocket' && !all && (fundAmount ?? 0) <= 0;
  const ok = name.trim().length > 0 && !badDates && !badFund;
  const shownFund = all ? pocket.balance : fundAmount ?? 0;

  async function save() {
    if (!ok) return;
    haptic('medium');
    const saved = await runSafe(() => saveTrip({
      id: trip?.id ?? crypto.randomUUID(),
      name: name.trim().slice(0, 40), startDate: from, endDate: to,
      ...(parseMoney(budget) ? { budget: parseMoney(budget)! } : {}),
      ...(source === 'pocket' ? { fund: { pocketId, amount: fundAmount } } : {}),
      autoTag,
      ...(trip ? { createdAt: trip.createdAt } : {}),
    }).then(() => true));
    if (!saved) return;
    showToast(t(trip ? 'trips.updated' : 'trips.created'));
    onClose();
  }

  async function remove() {
    if (!trip) return;
    const yes = await confirmAction({
      tone: 'neg',
      title: fill(t('trips.deleteTitle'), { name: trip.name }),
      body: t('trips.deleteBody'),
      confirmLabel: t('trips.delete'),
    });
    if (!yes) return;
    if (!(await runSafe(() => deleteTrip(trip.id).then(() => true)))) return;
    showToast(t('trips.deleted'));
    onClose();
    onDeleted?.();
  }

  return (
    <TripSheetFrame label={t(trip ? 'trips.editTitle' : 'trips.newTitle')} onClose={onClose}>
      <Field label={t('trips.name')}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('trips.namePh')} aria-label={t('trips.name')} maxLength={40} style={input} />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', columnGap: 10 }}>
        <Field label={t('trips.from')}>
          <DateInput value={from} onChange={(v) => { setFrom(v); if (to < v) setTo(v); }} label={t('trips.from')} />
        </Field>
        <Field label={t('trips.to')}>
          <DateInput value={to} min={from} onChange={setTo} label={t('trips.to')} />
        </Field>
      </div>
      {badDates && <p style={{ margin: '-6px 0 10px', fontSize: 'var(--fs-12)', color: 'var(--danger-text)' }}>{t('trips.badDates')}</p>}
      {showBudget ? (
        <Field label={t('trips.budget')}>
          <input
            value={groupTyped(budget)}
            onChange={(e) => setBudget(e.target.value.replace(/\D/g, '').slice(0, 12))}
            placeholder="2.000.000" inputMode="numeric" aria-label={t('trips.budget')} className="figures" style={input}
            autoFocus={!trip?.budget}
          />
        </Field>
      ) : (
        <button type="button" onClick={() => setShowBudget(true)} style={{ background: 'none', border: 'none', padding: '2px 0', margin: '0 0 14px', color: 'var(--q10)', fontSize: 'var(--fs-15)', fontWeight: 600, cursor: 'pointer' }}>
          {t('trips.addBudget')}
        </button>
      )}

      <Field label={t('trips.source')}>
        <Segmented
          label={t('trips.source')}
          value={source}
          onChange={setSource}
          options={[{ value: 'balance', label: t('trips.sourceBalance') }, { value: 'pocket', label: t('trips.sourcePocket') }]}
        />
      </Field>

      {source === 'pocket' && (
        hasSavings || trip?.fund ? (
          <>
            <div style={{ marginBottom: 12, minWidth: 0 }}>
              <PocketChips
                entries={entries.map((e) => ({ ...e, name: `${e.name} · ${formatMoney(e.balance)}` }))}
                value={pocketId}
                onChange={setPocketId}
                label={t('trips.sourcePocket')}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8, marginBottom: 12 }}>
              <button type="button" aria-pressed={all} onClick={() => setAll(true)} style={{ ...pill, ...(all ? chosen : {}) }}>{t('trips.allPocket')}</button>
              <button type="button" aria-pressed={!all} onClick={() => setAll(false)} style={{ ...pill, ...(!all ? chosen : {}) }}>{t('trips.someAmount')}</button>
            </div>
            {!all && (
              <Field label={t('trips.amountLabel')}>
                <input
                  value={groupTyped(amount)}
                  onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="1.000.000" inputMode="numeric" aria-label={t('trips.amountLabel')} className="figures" style={input}
                />
              </Field>
            )}
            {!all && (fundAmount ?? 0) > pocket.balance && (
              <p style={{ margin: '-6px 0 10px', fontSize: 'var(--fs-12)', color: 'var(--q25-text)' }}>{fill(t('trips.tooMuch'), { pocket: pocket.name, amount: formatMoney(pocket.balance) })}</p>
            )}
            <div data-testid="trip-fund-preview" style={{ display: 'grid', gap: 6, padding: '12px 14px', borderRadius: 14, background: 'color-mix(in srgb, var(--q10) 9%, var(--paper))', marginBottom: 12 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 'var(--fs-13)' }}>
                <span>{t('trips.previewBalance')}</span><b>{t('trips.unchanged')}</b>
              </span>
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 'var(--fs-13)' }}>
                <span>{pocket.name}</span><b className="figures">{fill(t('trips.pocketDown'), { amount: formatMoney(Math.min(shownFund, Math.max(0, pocket.balance))) })}</b>
              </span>
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('trips.pocketNote')}</span>
            </div>
          </>
        ) : (
          <p style={{ margin: '0 0 12px', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('trips.noSavings')}</p>
        )
      )}
      {source === 'balance' && <p style={{ margin: '0 0 12px', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('trips.balanceNote')}</p>}

      <SwitchRow on={autoTag} onChange={setAutoTag} title={t('trips.autoTag')} hint={t('trips.autoTagHint')} />
      <p style={{ margin: '0 0 14px', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('trips.countNote')}</p>

      <button type="button" disabled={!ok} onClick={() => void save()} style={{ ...mainButton, opacity: ok ? 1 : 0.4 }}>
        {t(trip ? 'action.save' : 'trips.create')}
      </button>
      {trip && (
        <button type="button" onClick={() => void remove()} style={{ ...pill, width: '100%', border: 'none', marginTop: 6, color: 'var(--danger-text)' }}>
          {t('trips.delete')}
        </button>
      )}
    </TripSheetFrame>
  );
}

/**
 * iOS draws <input type="date"> with its own height and pins the text to the
 * top. So the box shows our own label, vertically centred like every other
 * field, and an invisible native input on top opens the device's picker.
 */
function DateInput({ value, min, onChange, label }: { value: string; min?: string; onChange: (v: string) => void; label: string }) {
  const t = useT();
  return (
    <div style={{ ...input, position: 'relative', display: 'flex', alignItems: 'center' }}>
      <span className="figures" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{`${dateLabel(value, t)} ${value.slice(0, 4)}`}</span>
      <input
        type="date" value={value} min={min} aria-label={label} className="trip-date"
        onChange={(e) => { if (e.target.value) onChange(e.target.value); }}
        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* not supported */ } }}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 'none', padding: 0, margin: 0, fontSize: 'var(--fs-17)' }}
      />
    </div>
  );
}

const chosen = { border: '1.5px solid var(--q10)', background: 'color-mix(in srgb, var(--q10) 14%, var(--surface))' };
