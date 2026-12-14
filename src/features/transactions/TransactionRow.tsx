import { useT } from '@/i18n/language';
import { Chevron } from '@/components/ui/Chevron';
import { IconArrowBackUp, IconBell, IconBolt, IconCheck, IconCreditCard, IconLuggage } from '@tabler/icons-react';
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

/**
 * A card purchase seen from the period it was bought in (Root, 2026-11-23):
 * it's ticked where it's paid, so instead of the circle a card in a dashed
 * ring that takes you there. Never looks tickable, never ticks.
 */
export interface Echo {
  /** "Se paga el 2 Dic" / "Pagado · extracto del 2 Dic". */
  label: string;
  /** The colour of the period where it's paid (its quincena's text colour). */
  color: string;
  onGo: () => void;
  /** Moved by hand (payOn), not a card purchase: the arrow instead of the card. */
  moved?: boolean;
}

function EchoButton({ echo, size }: { echo: Echo; size: number }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); echo.onGo(); }}
      className="hit"
      data-testid="echo-go"
      aria-label={fill(t('transactions.echoGo'), { label: echo.label })}
      style={{
        width: size, height: size, minWidth: size, borderRadius: 999, flex: 'none', padding: 0,
        border: '1.5px dashed var(--line-strong)', background: 'transparent', color: 'var(--text-muted)',
        display: 'grid', placeItems: 'center', cursor: 'pointer',
      }}
    >
      {echo.moved ? <IconArrowBackUp size={size - 9} stroke={2} aria-hidden /> : <IconCreditCard size={size - 9} stroke={2} aria-hidden />}
    </button>
  );
}

/**
 * "Del 2 Ene": the row was moved by hand to another day (payOn, 2026-12-08);
 * the date is where it was before.
 */
export function MovedChip({ from }: { from: string }) {
  const t = useT();
  return (
    <span
      data-testid="moved-chip"
      aria-label={fill(t('transactions.movedFromLabel'), { date: shortDay(from) })}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 3, marginTop: 3, padding: '1px 8px 1px 6px', borderRadius: 999,
        fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--q10-text)', background: 'color-mix(in srgb, var(--q10) 14%, transparent)',
      }}
    >
      <IconArrowBackUp size={11} stroke={2.6} aria-hidden />
      {fill(t('transactions.movedFrom'), { date: shortDay(from) })}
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
  echo, boughtOn,
}: {
  /** Under the Pendientes filter every row is pending: the word isn't repeated. */
  hideStatus?: boolean;
  /** The purchase-period copy of a card purchase (see Echo). */
  echo?: Echo;
  /** The payment-period copy: the day it was bought ("Compra del 12 Nov") instead of "Se paga el". */
  boughtOn?: string;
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
  // An echo can't be chosen: its payment row is the same movement (counting it twice).
  const inSelection = onSeleccionar !== undefined && !echo;
  const isIncome = tx.type === 'income';
  const isPaid = tx.status === 'paid';
  const isCredit = paymentMethod?.type === 'credit';
  const textColor = echo ? 'var(--text-muted)' : 'var(--text)';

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

  const circle = echo ? <EchoButton echo={echo} size={24} /> : (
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
        // Prototype (Falta pagar): a 32 px circle on the right, green and ticked once paid.
        width: 32, height: 32, minWidth: 32, borderRadius: 999, flex: 'none', padding: 0,
        border: `1.5px solid ${marked ? brandColor : 'var(--line-strong)'}`,
        background: marked ? brandColor : 'transparent',
        color: marked ? 'var(--on-accent)' : 'transparent',
        display: 'grid', placeItems: 'center', cursor: 'pointer',
        transition: 'background-color var(--dur-fast) var(--ease-spring-out), border-color var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <IconCheck size={16} stroke={2.6} aria-hidden />
    </button>
  );

  // The prototype's row: a quiet square, the concept over category · method,
  // the amount on the right. Paid needs no word (the circle says it); only
  // Programado and Anulado still do.
  const showStatus = !hideStatus && !echo && (tx.status === 'scheduled' || tx.status === 'cancelled');
  return (
    <div
      data-testid="tx-row"
      data-echo={echo ? '' : undefined}
      // The blue reaches the card's edges (Root, 2026-12-11): .tx-picked in index.css.
      className={inSelection && selected ? 'tx-picked' : undefined}
      id={boughtOn ? `pay-${tx.id}` : undefined}
      style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', minHeight: 60,
        background: 'transparent',
        opacity: echo && onSeleccionar ? 0.5 : 1,
      }}
    >
      <button
        type="button"
        disabled={echo && onSeleccionar !== undefined}
        onClick={inSelection ? onSeleccionar : onOpen}
        className="tx-main"
        style={{
          flex: 1, minWidth: 0, minHeight: 44, textAlign: 'left', background: 'none', border: 'none',
          padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, color: textColor, font: 'inherit',
        }}
      >
        <MovementAvatar
          concept={tx.concept}
          icon={category?.icon ?? (isIncome ? 'salary' : 'other')}
          color={category ? categoryColor(category) : UNCATEGORIZED_COLOR}
          size={40}
          neutral
        />

        <span className="tx-text" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span
              className="tx-concept"
              style={{
                minWidth: 0, fontSize: 'var(--fs-15)', fontWeight: 500,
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

          <span className="tx-meta" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
            {meta}
          </span>

          {/* Entered in another currency: the original, as a note. */}
          {tx.currency && tx.originalAmount != null && tx.fxRate != null && (
            <span className="figures" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
              {/* From a shared account: what it was there, "(equivale a 10 USD)". */}
              {fill(t(tx.sharedGroupId ? 'shared.equivalent' : 'form.originalNote'), {
                original: formatMoneyCents(tx.originalAmount, tx.currency),
                currency: tx.currency,
                rate: formatRate(tx.fxRate),
              })}
            </span>
          )}

          {echo ? (
            <span data-testid="echo-label" style={{ fontSize: 'var(--fs-12)', color: echo.color, fontWeight: 500 }}>
              {/* The arrow stays with the last word (audit 2026-12-14, FE-1). */}
              {echo.label.split(' ').slice(0, -1).join(' ')}{' '}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, whiteSpace: 'nowrap' }}>{echo.label.split(' ').slice(-1)[0]}<Chevron dir="right" size={14} /></span>
            </span>
          ) : boughtOn ? (
            <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
              {fill(t('transactions.boughtOn'), { date: shortDate(boughtOn) })}
            </span>
          ) : isCredit && tx.cyclePaymentDate && (
            <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
              {capitalize(t('transactions.paidOnShort'))} {shortDate(tx.payOn ?? tx.cyclePaymentDate)}
            </span>
          )}
          {!echo && tx.payOn && <MovedChip from={tx.cyclePaymentDate ?? tx.date} />}
        </span>

        <span className="tx-amt" style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
          <span
            className="figures"
            style={{ fontWeight: 500, fontSize: 'var(--fs-15)', color: isIncome ? 'var(--positive-text)' : textColor, whiteSpace: 'nowrap' }}
          >
            {isIncome ? '+' : ''}{formatMoney(tx.amount)}
          </span>
          {showStatus && (
            <span style={{ fontSize: 'var(--fs-12)', color: statusColor, fontWeight: 500 }}>
              {statusLabel}
            </span>
          )}
        </span>
      </button>
      {circle}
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
  tx, category, paymentMethod, onTogglePaid, onOpen, selected, onSeleccionar: select, fresh = false, hasReminder = false, echo, boughtOn,
}: Parameters<typeof TransactionRow>[0] & {
  /** Just recorded from the inbox: a faint amber wash for a few seconds. */
  fresh?: boolean;
}) {
  const t = useT();
  // An echo can't be chosen (see TransactionRow).
  const onSeleccionar = echo ? undefined : select;
  const inSelection = onSeleccionar !== undefined;
  const isIncome = tx.type === 'income';
  const isPaid = tx.status === 'paid';
  const marked = inSelection ? Boolean(selected) : isPaid;
  const brandColor = inSelection ? 'var(--q10)' : 'var(--positive)';
  const primary = echo && select ? undefined : inSelection ? onSeleccionar : onOpen;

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
      data-echo={echo ? '' : undefined}
      id={boughtOn ? `pay-${tx.id}` : undefined}
      onClick={primary}
      style={{
        opacity: echo && select ? 0.5 : 1, color: echo ? 'var(--text-muted)' : undefined,
        display: 'grid', gridTemplateColumns: TABLE_COLUMNS, gap: 12, alignItems: 'center',
        padding: 8, borderRadius: 14,
        background: selected ? 'var(--q10-soft)' : fresh ? 'color-mix(in srgb, var(--q10) 5%, transparent)' : 'transparent',
        transition: 'background 1s ease',
      }}
    >
      {echo ? <EchoButton echo={echo} size={24} /> : <button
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
      </button>}

      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); primary?.(); }}
        style={{
          display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, padding: 0,
          border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer', color: echo ? 'var(--text-muted)' : 'var(--text)',
        }}
      >
        <CategoryAvatar
          icon={category?.icon ?? (isIncome ? 'salary' : 'other')}
          color={category ? categoryColor(category) : UNCATEGORIZED_COLOR}
          size={36}
        />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span className="tx-concept" style={{
              minWidth: 0, fontSize: 'var(--fs-15)', fontWeight: 500,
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

      <span className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{shortDate(boughtOn ? tx.payOn ?? tx.cyclePaymentDate ?? tx.date : tx.date)}</span>
      <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {paymentMethod?.name ?? '—'}
      </span>
      <span style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: echo ? echo.color : statusColor }}>{echo ? <>{echo.label} <Chevron dir="right" size={14} /></> : statusLabel}</span>
      <span className="figures" style={{ textAlign: 'right', fontWeight: 600, fontSize: 'var(--fs-15)', color: isIncome ? 'var(--positive-text)' : echo ? 'var(--text-muted)' : 'var(--text)' }}>
        {isIncome ? '+' : ''}{formatMoney(tx.amount)}
      </span>
    </div>
  );
}
