import type { ReactNode } from 'react';
import { IconX } from '@tabler/icons-react';
import { useT } from '@/i18n/language';
import { Button } from './Button';

/**
 * The two sheet headers (design review 2026-11-10, lot 7). Two rules:
 *  - A sheet that only shows something: title and ✕ (`SheetHeader`).
 *  - A sheet that saves: "Cancelar" on top-left, the title in the middle and
 *    the one main button at the bottom (`SheetFormHeader` + `SheetSave`).
 */
export function SheetHeader({ title, subtitle, onClose, lead, trailing, size = 17 }: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  /** Replaces the title when the sheet is a level deeper (a back link). */
  lead?: ReactNode;
  /** Beside the ✕ (a prev/next pill, say). */
  trailing?: ReactNode;
  size?: 17 | 22;
}) {
  const t = useT();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 34 }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        {lead ?? <h2 style={{ margin: 0, fontSize: size, fontWeight: 600 }}>{title}</h2>}
        {subtitle && <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{subtitle}</span>}
      </span>
      {trailing}
      <button
        type="button"
        onClick={onClose}
        aria-label={t('action.close')}
        className="hit"
        style={{ width: 30, height: 30, borderRadius: 999, border: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)', color: 'var(--text-muted)', cursor: 'pointer', flex: 'none' }}
      >
        <IconX size={15} stroke={2} aria-hidden />
      </button>
    </div>
  );
}

export function SheetFormHeader({ title, onCancel }: { title: ReactNode; onCancel: () => void }) {
  const t = useT();
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 8 }}>
      <button
        type="button"
        onClick={onCancel}
        style={{ justifySelf: 'start', minHeight: 'var(--tap)', padding: 0, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', cursor: 'pointer' }}
      >
        {t('action.cancel')}
      </button>
      <h2 style={{ margin: 0, fontSize: 'var(--fs-17)', fontWeight: 600, textAlign: 'center' }}>{title}</h2>
      <span />
    </div>
  );
}

/** The one main button at the bottom of a sheet that saves. */
export function SheetSave({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children?: ReactNode }) {
  const t = useT();
  return (
    <Button full onClick={onClick} disabled={disabled} style={{ marginTop: 16 }}>
      {children ?? t('action.save')}
    </Button>
  );
}
