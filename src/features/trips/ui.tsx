/** The trips' sheet frame and the few styles they share (same look as Mis ahorros). */
import type { CSSProperties, ReactNode } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { SheetHeader } from '@/components/ui/SheetHeader';
import { useT } from '@/i18n/language';
import { dateLabel } from '@/lib/dateLabels';

export function TripSheetFrame({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return (
    <Sheet label={label} onClose={onClose} maxHeight="90%">
      <div style={{ marginBottom: 14 }}><SheetHeader title={label} onClose={onClose} /></div>
      {children}
    </Sheet>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'grid', gap: 6, marginBottom: 12, minWidth: 0 }}>
      <span style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-muted)' }}>{label}</span>
      {children}
    </div>
  );
}

/** A small iOS-style switch row. */
export function SwitchRow({ on, onChange, title, hint }: { on: boolean; onChange: (v: boolean) => void; title: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 14px', borderRadius: 14, border: 'none', background: 'var(--surface-sunken)', cursor: 'pointer', color: 'var(--text)', textAlign: 'left', marginBottom: 12 }}>
      <span style={{ flex: 1, display: 'grid', gap: 2 }}>
        <span style={{ fontSize: 'var(--fs-15)', fontWeight: 600 }}>{title}</span>
        {hint && <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{hint}</span>}
      </span>
      <span aria-hidden style={{ width: 42, height: 26, borderRadius: 999, background: on ? 'var(--q10)' : 'var(--handle)', position: 'relative', flex: 'none', transition: 'background var(--dur-fast)' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 19 : 3, width: 20, height: 20, borderRadius: 10, background: 'var(--knob)', transition: 'left var(--dur-fast)' }} />
      </span>
    </button>
  );
}

export const roundButton: CSSProperties = {
  // 30 px to the eye, 44 px to the finger (audit C-7): a clear border.
  width: 44, height: 44, borderRadius: 999, border: '7px solid transparent', backgroundClip: 'padding-box', cursor: 'pointer',
  background: 'var(--surface-sunken)', color: 'var(--text-muted)', display: 'grid', placeItems: 'center', boxSizing: 'border-box', margin: -7,
};
export const pill: CSSProperties = {
  height: 44, borderRadius: 14, cursor: 'pointer', fontWeight: 600, fontSize: 'var(--fs-15)',
  border: '1.5px solid var(--line)', background: 'transparent', color: 'var(--text)',
};
export const mainButton: CSSProperties = { ...pill, width: '100%', height: 50, border: 'none', background: 'var(--action)', color: 'var(--on-action)' };
export const input: CSSProperties = {
  height: 44, borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--text)', padding: '0 12px', fontSize: 'var(--fs-17)', minWidth: 0, width: '100%', boxSizing: 'border-box',
};
export const card: CSSProperties = { background: 'var(--surface)', border: 'none', borderRadius: 20, padding: 16 };

/**
 * iOS draws <input type="date"> with its own height and pins the text to the
 * top. So the box shows our own label, vertically centred like every other
 * field, and an invisible native input on top opens the device's picker.
 */
export function DateInput({ value, min, onChange, label }: { value: string; min?: string; onChange: (v: string) => void; label: string }) {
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

