import { useT } from '@/i18n/language';
import { IconBell, IconBolt, IconCheck, IconLuggage } from '@tabler/icons-react';
import { CategoryAvatar } from '@/components/ui/CategoryIcon';
import { MovementAvatar } from '@/components/ui/BrandIcon';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import type { Category, PaymentMethod, Transaction } from '@/domain/types';
import { formatMoney, formatMoneyCents } from '@/domain/money/format';
import { shortDay } from '@/lib/formatShortDate';
import { fill } from '@/lib/dateLabels';
import { formatRate } from '@/lib/currencies';

/**
 * The trace of what arrived on its own (BANDEJA.md): an amber bolt beside
 * the concept. The detail says where from ("Origen: SMS Bancolombia").
 */
export function ArrivedAloneMark() {
  const t = useT();
  return (
    <span role="img" aria-label={t('inbox.arrivedAlone')} title={t('inbox.arrivedAlone')} style={{ display: 'inline-flex', flex: 'none', color: 'var(--q10)' }}>
      <IconBolt size={13} stroke={2.2} aria-hidden />
    </span>
  );
}

/** A reminder still to fire for this movement: a small bell beside the concept. */
export function ReminderMark() {
  const t = useT();
  return (
    <span role="img" aria-label={t('transactions.reminderOn')} title={t('transactions.reminderOn')} style={{ display: 'inline-flex', flex: 'none', color: 'var(--q10-text)' }}>
      <IconBell size={13} stroke={2.2} aria-hidden />
    </span>
  );
}

/** A row that comes from a shared account (COMPARTIDAS.md): two small heads. */
export function SharedMark() {
  const t = useT();
  return (
    <span role="img" aria-label={t('shared.badge')} title={t('shared.badge')} style={{ display: 'inline-flex', flex: 'none', color: 'var(--q10-text)' }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2 M16 3.13a4 4 0 0 1 0 7.75 M21 21v-2a4 4 0 0 0 -3 -3.85" />
      </svg>
    </span>
  );
}

/** It belongs to a trip (VIAJES.md). */
export function TripMark() {
  const t = useT();
  return (
    <span role="img" aria-label={t('trips.mark')} title={t('trips.mark')} style={{ display: 'inline-flex', flex: 'none', color: 'var(--q10-text)' }}>
      <IconLuggage size={14} stroke={2.2} aria-hidden />
    </span>
  );
}

/** Starts uppercase when it opens a line (UI copy rule). */
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function shortDate(iso: string): string {
  return shortDay(iso);
}

/**
 * Transaction row. The amount goes on the SAME line as the concept, and
 * the status below it, on the right: the amount and status used to have
 * their own column and stole width from the text, so almost every
 * concept and subtitle came out truncated ("Zapatos (…)", "Débi…").
 */
export function TransactionRow({
  tx, category, paymentMethod, onTogglePaid, onOpen, selected, onSeleccionar, hasReminder = false, hideStatus = false,
}: {
  /** Under the Pendientes filter every row is pending: the word isn't repeated. */
  hideStatus?: boolean;
  tx: Transaction;
  /** Its reminder is still to fire: shows the bell. */
  hasReminder?: boolean;
  category: Category | undefined;
  paymentMethod: PaymentMethod | undefined;
  onTogglePaid: () => void;
  onOpen: () => void;
  /** With a value, the row is in selection mode: the circle selects
   *  instead of marking paid, and tapping the row also selects instead of opening the form. */
  selected?: boolean;
  onSeleccionar?: () => void;
}) {
  const t = useT();
  const inSelection = onSeleccionar !== undefined;
  const isIncome = tx.type === 'income';
  const isPaid = tx.status === 'paid';
  const isCredit = paymentMethod?.type === 'credit';

  // In selection mode the circle is blue (select); outside of it, green
  // (already paid). Two meanings, two colors.
  const marked = inSelection ? Boolean(selected) : isPaid;
  const brandColor = inSelection ? 'var(--q10)' : 'var(--positive)';

  // Esencial (option A, "como Ajustes"): the day lives in the day's header,
  // so the subtitle is category · method, plus the installment ("2 de 6").
  const installment = tx.installmentCount && tx.installmentCount > 1
    ? fill(t('transactions.installmentOf'), { n: tx.installmentNumber ?? 1, total: tx.installmentCount })
    : null;
  const meta = [category?.name, paymentMethod?.name, installment].filter(Boolean).join(' · ');

  const statusLabel =
    isPaid ? (isIncome ? t('status.received') : t('status.paid'))
    : tx.status === 'scheduled' ? t('status.scheduled')
    : tx.status === 'cancelled' ? t('status.cancelled')
    : t('status.pending');

  const statusColor =
    isPaid ? (isIncome ? 'var(--positive-text)' : 'var(--text-faint)')
    : tx.status === 'cancelled' ? 'var(--text-faint)'
    : tx.status === 'scheduled' ? 'var(--q10-text)'
    // Amber is only the quincena del 25 and Hoy (Esencial, F-12).
    : 'var(--text-muted)';

  return (
    <div
      data-testid="tx-row"
      style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px 10px 12px', minHeight: 60,
        background: inSelection && selected ? 'color-mix(in srgb, var(--q10) 8%, transparent)' : 'transparent',
      }}
    >
      <button
        type="button"
        onClick={inSelection ? onSeleccionar : onTogglePaid}
        className="hit"
        aria-pressed={inSelection ? Boolean(selected) : undefined}
        aria-label={inSelection
          ? t(selected ? 'transactions.removeFrom' : 'transactions.selectOne').replace('{c}', tx.concept)
          // The concept is put inside the label on purpose: with twenty
          // rows, twenty buttons named "Mark as paid" tell a screen
          // reader user nothing.
          : t('transactions.markAs')
              .replace('{c}', tx.concept)
              .replace('{state}', isPaid
                ? t(isIncome ? 'transactions.stateNotReceived' : 'transactions.statePending')
                : t(isIncome ? 'transactions.stateReceived' : 'transactions.statePaid'))}
        style={{
          width: 22, height: 22, minWidth: 22, borderRadius: 999, flex: 'none', padding: 0,
          border: `1.5px solid ${marked ? brandColor : 'var(--line-strong)'}`,
          background: marked ? brandColor : 'transparent',
          color: marked ? 'var(--on-accent)' : 'transparent',
          display: 'grid', placeItems: 'center', cursor: 'pointer',
          transition: 'all var(--dur-fast) var(--ease-spring-out)',
        }}
      >
        <IconCheck size={13} stroke={3} aria-hidden />
      </button>

      <button
        type="button"
        onClick={inSelection ? onSeleccionar : onOpen}
        style={{
          flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none',
          padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, color: 'var(--text)',
        }}
      >
        <MovementAvatar
          concept={tx.concept}
          icon={category?.icon ?? (isIncome ? 'salary' : 'other')}
          color={category ? categoryColor(category) : UNCATEGORIZED_COLOR}
          size={34}
        />

        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 5 }}>
              <span
                style={{
                  minWidth: 0, fontSize: 'var(--fs-17)', fontWeight: 500, letterSpacing: '-0.01em',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  textDecoration: tx.status === 'cancelled' ? 'line-through' : undefined,
                }}
              >
                {tx.concept}
              </span>
              {tx.source && <ArrivedAloneMark />}
              {tx.sharedKind && <SharedMark />}
              {tx.tripId && <TripMark />}
              {hasReminder && <ReminderMark />}
            </span>
            <span
              className="figures"
              style={{ flex: 'none', fontWeight: 600, fontSize: 'var(--fs-17)', color: isIncome ? 'var(--positive-text)' : 'var(--text)' }}
            >
              {isIncome ? '+ ' : ''}{formatMoney(tx.amount)}
            </span>
          </span>

          <span style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
            <span
              style={{
                flex: 1, minWidth: 0, fontSize: 'var(--fs-13)', color: 'var(--text-muted)',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}
            >
              {meta}
            </span>
            {!hideStatus && (
              <span style={{ flex: 'none', fontSize: 'var(--fs-12)', color: statusColor, fontWeight: 600 }}>
                {statusLabel}
              </span>
            )}
          </span>

          {/* Entered in another currency: the original, as a note. */}
          {tx.currency && tx.originalAmount != null && tx.fxRate != null && (
            <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-faint)', marginTop: 1 }}>
              {/* From a shared account: what it was there, "(equivale a 10 USD)". */}
              {fill(t(tx.sharedGroupId ? 'shared.equivalent' : 'form.originalNote'), {
                original: formatMoneyCents(tx.originalAmount, tx.currency),
                currency: tx.currency,
                rate: formatRate(tx.fxRate),
              })}
            </span>
          )}

          {isCredit && tx.cyclePaymentDate && (
            <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 1 }}>
              {capitalize(t('transactions.paidOnShort'))} {shortDate(tx.cyclePaymentDate)}
            </span>
          )}
        </span>
      </button>
    </div>
  );
}

/** The desktop table (§9g): check · concept + category · date · method · status · amount. */
export const TABLE_COLUMNS = '32px minmax(0, 1fr) 90px 100px 96px 140px';

/**
 * The same transaction as a table row, for Movimientos embedded in Inicio on
 * desktop. Same buttons and names as the phone row — the circle marks it
 * paid (or selects it while selecting) and the concept opens the form — so
 * nothing about what a row does changes with the width.
 */
export function TransactionTableRow({
  tx, category, paymentMethod, onTogglePaid, onOpen, selected, onSeleccionar, fresh = false, hasReminder = false,
}: Parameters<typeof TransactionRow>[0] & {
  /** Just recorded from the inbox: a faint amber wash for a few seconds. */
  fresh?: boolean;
}) {
  const t = useT();
  const inSelection = onSeleccionar !== undefined;
  const isIncome = tx.type === 'income';
  const isPaid = tx.status === 'paid';
  const marked = inSelection ? Boolean(selected) : isPaid;
  const brandColor = inSelection ? 'var(--q10)' : 'var(--positive)';
  const primary = inSelection ? onSeleccionar : onOpen;

  const statusLabel =
    isPaid ? (isIncome ? t('status.received') : t('status.paid'))
    : tx.status === 'scheduled' ? t('status.scheduled')
    : tx.status === 'cancelled' ? t('status.cancelled')
    : t('status.pending');
  const statusColor =
    isPaid ? 'var(--positive-text)'
    : tx.status === 'scheduled' ? 'var(--committed)'
    : 'var(--text-faint)'; // pending and cancelled: grey, as in the prototype

  return (
    // The whole row is a mouse target; keyboard and screen readers use the
    // two real buttons inside it.
    <div
      className="row-hover"
      data-testid="tx-table-row"
      data-fresh={fresh || undefined}
      onClick={primary}
      style={{
        display: 'grid', gridTemplateColumns: TABLE_COLUMNS, gap: 12, alignItems: 'center',
        padding: 8, borderRadius: 14,
        background: selected ? 'var(--q10-soft)' : fresh ? 'color-mix(in srgb, var(--q10) 5%, transparent)' : 'transparent',
        transition: 'background 1s ease',
      }}
    >
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); if (inSelection) onSeleccionar?.(); else onTogglePaid(); }}
        aria-pressed={inSelection ? Boolean(selected) : undefined}
        aria-label={inSelection
          ? t(selected ? 'transactions.removeFrom' : 'transactions.selectOne').replace('{c}', tx.concept)
          : t('transactions.markAs')
              .replace('{c}', tx.concept)
              .replace('{state}', isPaid
                ? t(isIncome ? 'transactions.stateNotReceived' : 'transactions.statePending')
                : t(isIncome ? 'transactions.stateReceived' : 'transactions.statePaid'))}
        style={{
          width: 24, height: 24, borderRadius: 999, padding: 0,
          border: `1.5px solid ${marked ? brandColor : 'var(--line-strong)'}`,
          background: marked ? brandColor : 'transparent',
          color: marked ? 'var(--on-accent)' : 'transparent',
          display: 'grid', placeItems: 'center', cursor: 'pointer',
          transition: 'all var(--dur-fast) var(--ease-spring-out)',
        }}
      >
        <IconCheck size={14} stroke={2.6} aria-hidden />
      </button>

      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); primary?.(); }}
        style={{
          display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, padding: 0,
          border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer', color: 'var(--text)',
        }}
      >
        <CategoryAvatar
          icon={category?.icon ?? (isIncome ? 'salary' : 'other')}
          color={category ? categoryColor(category) : UNCATEGORIZED_COLOR}
          size={36}
        />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span style={{
              minWidth: 0, fontSize: 'var(--fs-15)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              textDecoration: tx.status === 'cancelled' ? 'line-through' : undefined,
            }}>
              {tx.concept}
            </span>
            {tx.source && <ArrivedAloneMark />}
            {tx.sharedKind && <SharedMark />}
              {tx.tripId && <TripMark />}
            {hasReminder && <ReminderMark />}
          </span>
          <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {category?.name ?? t('analytics.noCategory')}
            {tx.currency && tx.originalAmount != null && tx.fxRate != null
              ? ` · ${fill(t('form.originalNote'), { original: formatMoneyCents(tx.originalAmount, tx.currency), currency: tx.currency, rate: formatRate(tx.fxRate) })}`
              : ''}
          </span>
        </span>
      </button>

      <span className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{shortDate(tx.date)}</span>
      <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {paymentMethod?.name ?? '—'}
      </span>
      <span style={{ fontSize: 'var(--fs-12)', fontWeight: 700, color: statusColor }}>{statusLabel}</span>
      <span className="figures" style={{ textAlign: 'right', fontWeight: 700, fontSize: 'var(--fs-15)', color: isIncome ? 'var(--positive-text)' : 'var(--text)' }}>
        {isIncome ? '+ ' : ''}{formatMoney(tx.amount)}
      </span>
    </div>
  );
}
