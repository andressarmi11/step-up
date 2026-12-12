import { IconArrowsRightLeft, IconCheck, IconTrash } from '@tabler/icons-react';
import { useT } from '@/i18n/language';

/**
 * Design review 2026-11-10: while selecting on the phone, the bar at the
 * bottom is the actions bar. It covers the tab bar and its +: one blue
 * button, red only as text. Movimientos and Inicio (1.37.0) share it.
 */
export function SelectionBar({ enabled, count, onDelete, onMarkPaid, onMove }: {
  enabled: boolean;
  /** How many are picked: one says "Pagado", more "Pagados" (Root, 2026-12-11). */
  count: number;
  onDelete: () => void;
  onMarkPaid: () => void;
  /** "Mover" (2026-12-08): the chosen ones to another quincena. */
  onMove?: () => void;
}) {
  const t = useT();
  return (
    <div
      role="toolbar"
      aria-label={t('transactions.selectionActions')}
      style={{
        position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 45,
        padding: '12px 14px calc(var(--safe-bottom) + 12px)',
        background: 'var(--surface)', borderTop: '1px solid var(--line)',
      }}
    >
      <div style={{ maxWidth: 560, marginInline: 'auto', display: 'grid', gridTemplateColumns: onMove ? '1fr 1fr 1fr' : '1fr 1fr', gap: 8 }}>
        <button type="button" onClick={onDelete} disabled={!enabled} style={barAction(enabled, false)}>
          <IconTrash size={17} stroke={2} aria-hidden />
          {t('action.delete')}
        </button>
        {onMove && (
          <button type="button" onClick={onMove} disabled={!enabled} style={{ ...barAction(enabled, false), color: enabled ? 'var(--q10-text)' : 'var(--text-faint)' }}>
            <IconArrowsRightLeft size={17} stroke={2} aria-hidden />
            {t('move.selected')}
          </button>
        )}
        {/* One short word on one line, like its neighbours (Root, 2026-12-11: "Marcar pagados" broke in two). */}
        <button type="button" onClick={onMarkPaid} disabled={!enabled} aria-label={t(count === 1 ? 'transactions.markPaidOne' : 'transactions.markPaidMany')} style={barAction(enabled, true)}>
          <IconCheck size={17} stroke={2.4} aria-hidden />
          {t(count === 1 ? 'transactions.markPaidShortOne' : 'transactions.markPaidShort')}
        </button>
      </div>
    </div>
  );
}

function barAction(on: boolean, primary: boolean): React.CSSProperties {
  return {
    height: 50, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    border: primary ? 'none' : '1px solid var(--line-strong)',
    background: primary ? (on ? 'var(--action)' : 'var(--surface-sunken)') : 'none',
    color: !on ? 'var(--text-faint)' : primary ? 'var(--on-action)' : 'var(--danger-text)',
    fontWeight: 600, fontSize: 'var(--fs-15)', whiteSpace: 'nowrap', minWidth: 0, padding: '0 8px', cursor: on ? 'pointer' : 'not-allowed',
  };
}
