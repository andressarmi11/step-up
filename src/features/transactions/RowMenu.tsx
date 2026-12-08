import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconArrowBackUp, IconCheck, IconChevronDown, IconCircle, IconCreditCard, IconListCheck, IconPencil } from '@tabler/icons-react';
import { useT } from '@/i18n/language';
import { useDialogo } from '@/components/ui/useDialogo';
import { formatMoney } from '@/domain/money/format';
import { fill } from '@/lib/dateLabels';
import { shortDay, shortRange } from '@/lib/formatShortDate';
import type { MoveTarget } from '@/domain/period/move';
import type { ISODate, Transaction } from '@/domain/types';

export interface RowMenuProps {
  tx: Transaction;
  /** "Mastercard Black · Vence el 2 Ene": what the lifted card says under the concept. */
  subtitle: string;
  targets: MoveTarget[];
  /** The name of each target's period ("Quincena del 10"). */
  periodName: (target: MoveTarget) => string;
  today: ISODate;
  /** Where the money would leave if nobody had moved it: shown as "Volver al…" once moved. */
  natural: ISODate;
  /** null: it can't be moved here (a shared account's row, a card payment). */
  move: ((day: ISODate) => void) | null;
  /** Hint instead of "Mover a…" when it can't be moved. */
  moveHint?: string;
  /** A card purchase whose statement is still to pay: opens "Pagarla el…". */
  onCardPayment?: () => void;
  onTogglePaid: () => void;
  onSelect?: () => void;
  onEdit: () => void;
  onClose: () => void;
}

/**
 * The glass context menu (Root, 2026-12-08, "Tarjeta + menú de cristal"):
 * a long press lifts the row over a blurred screen with Marcar pagado,
 * Mover a… (the next quincenas as pills, or the phone's own date picker),
 * Seleccionar and Editar.
 */
export function RowMenu(p: RowMenuProps) {
  const t = useT();
  const ref = useDialogo(p.onClose);
  const [moving, setMoving] = useState(false);
  const isCard = Boolean(p.onCardPayment);
  const paid = p.tx.status === 'paid';
  const act = (fn: () => void) => () => { p.onClose(); fn(); };

  const item = (label: ReactNode, icon: ReactNode, onClick: () => void, o: { testId?: string; expanded?: boolean } = {}) => (
    <button
      type="button"
      role="menuitem"
      data-testid={o.testId}
      aria-expanded={o.expanded}
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, width: '100%', minHeight: 48,
        padding: '0 16px', border: 'none', borderTop: '0.5px solid color-mix(in srgb, var(--text) 14%, transparent)',
        background: 'transparent', color: 'var(--text)', fontFamily: 'inherit', fontSize: 'var(--text-md)', textAlign: 'left', cursor: 'pointer',
      }}
    >
      <span>{label}</span>
      <span aria-hidden style={{ color: 'var(--text-muted)', display: 'grid' }}>{icon}</span>
    </button>
  );

  const pill = (label: ReactNode, onClick: () => void, key: string, testId?: string) => (
    <button
      key={key}
      type="button"
      data-testid={testId}
      onClick={onClick}
      style={{
        minHeight: 36, padding: '0 13px', borderRadius: 999, border: '1px solid var(--line-strong)',
        background: 'var(--surface)', color: 'var(--text)', fontFamily: 'inherit', fontSize: 'var(--text-sm)', fontWeight: 600, cursor: 'pointer',
      }}
    >
      {label}
    </button>
  );

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={fill(t('move.menuLabel'), { concept: p.tx.concept })}
      data-testid="row-menu"
      onClick={p.onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 70, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12,
        padding: '24px 18px calc(var(--safe-bottom) + 24px)',
        background: 'color-mix(in srgb, black 28%, transparent)',
        backdropFilter: 'blur(14px) saturate(1.1)', WebkitBackdropFilter: 'blur(14px) saturate(1.1)',
        animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 420, margin: '0 auto', background: 'var(--surface)', borderRadius: 20, padding: '14px 16px',
          boxShadow: '0 18px 40px rgba(0,0,0,.28)', display: 'flex', alignItems: 'center', gap: 12,
          animation: 'slideUp var(--dur-med) var(--ease-spring-out)',
        }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontWeight: 650, fontSize: 'var(--fs-15)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.tx.concept}</span>
          <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 2 }}>{p.subtitle}</span>
        </span>
        <span className="figures" style={{ fontWeight: 700, fontSize: 'var(--fs-15)', whiteSpace: 'nowrap' }}>{formatMoney(p.tx.amount)}</span>
      </div>

      <div
        role="menu"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 420, margin: '0 auto', borderRadius: 20, overflow: 'hidden',
          background: 'color-mix(in srgb, var(--surface) 78%, transparent)',
          backdropFilter: 'blur(24px) saturate(1.6)', WebkitBackdropFilter: 'blur(24px) saturate(1.6)',
          border: '0.5px solid color-mix(in srgb, var(--text) 10%, transparent)', boxShadow: '0 14px 40px rgba(0,0,0,.22)',
        }}
      >
        <div style={{ marginTop: -0.5 }}>
          {item(t(paid ? 'move.markPending' : 'cf.markPaidOne'), paid ? <IconCircle size={18} /> : <IconCheck size={18} />, act(p.onTogglePaid), { testId: 'menu-paid' })}
        </div>
        {isCard && item(t('move.cardPayment'), <IconCreditCard size={18} />, act(p.onCardPayment!), { testId: 'menu-card-payment' })}
        {p.move ? (
          <>
            {item(
              <b style={{ fontWeight: 650 }}>{t(isCard ? 'move.onlyThis' : 'move.title')}</b>,
              <IconChevronDown size={18} style={{ transform: moving ? 'rotate(180deg)' : 'none', transition: 'transform var(--dur-fast)' }} />,
              () => setMoving((v) => !v),
              { testId: 'menu-move', expanded: moving },
            )}
            {moving && (
              <div data-testid="move-targets" style={{ display: 'flex', flexWrap: 'wrap', gap: 7, padding: '2px 16px 14px' }}>
                {p.targets.map((target) => pill(
                  target.now ? t('move.today') : <>{p.periodName(target)} <span style={{ fontWeight: 500, opacity: 0.7 }}>· {shortRange(target.period.start, target.period.end)}</span></>,
                  act(() => p.move!(target.day)),
                  target.period.key,
                  'move-target',
                ))}
                <label
                  style={{
                    position: 'relative', display: 'inline-flex', alignItems: 'center', minHeight: 36, padding: '0 13px', borderRadius: 999,
                    border: '1px solid var(--line-strong)', background: 'var(--surface)', color: 'var(--text)', fontSize: 'var(--text-sm)', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  {t('move.otherDay')}
                  {/* The phone's own calendar, over the pill (never a picker of ours). */}
                  <input
                    type="date"
                    aria-label={t('move.otherDayLabel')}
                    data-testid="move-date"
                    min={p.today}
                    onChange={(e) => { const day = e.target.value; if (day) act(() => p.move!(day))(); }}
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
                  />
                </label>
                {p.tx.payOn && pill(<><IconArrowBackUp size={14} style={{ verticalAlign: -2 }} /> {fill(t('move.back'), { date: shortDay(p.natural) })}</>, act(() => p.move!(p.natural)), 'back', 'move-back')}
              </div>
            )}
          </>
        ) : p.moveHint ? (
          <p style={{ margin: 0, padding: '12px 16px', borderTop: '0.5px solid color-mix(in srgb, var(--text) 14%, transparent)', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
            {p.moveHint}
          </p>
        ) : null}
        {p.onSelect && item(t('action.select'), <IconListCheck size={18} />, act(p.onSelect), { testId: 'menu-select' })}
        {item(t('action.edit'), <IconPencil size={18} />, act(p.onEdit), { testId: 'menu-edit' })}
      </div>
    </div>,
    document.body,
  );
}
