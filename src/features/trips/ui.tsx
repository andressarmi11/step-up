/** The trips' sheet frame and the few styles they share (same look as Mis ahorros). */
import { useVisualViewport } from '@/app/useVisualViewport';
import type { CSSProperties, ReactNode } from 'react';
import { IconX } from '@tabler/icons-react';
import { useDialogo } from '@/components/ui/useDialogo';
import { useT } from '@/i18n/language';

export function TripSheetFrame({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const t = useT();
  const ref = useDialogo(onClose);
  // Sized to what's visible, so the button stays above the keyboard (audit C-4).
  const box = useVisualViewport();
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, ...(box ? { top: box.top, height: box.height, bottom: 'auto' } : {}), background: 'color-mix(in srgb, black 40%, transparent)', display: 'flex',
        alignItems: 'flex-end', zIndex: 60, animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 560, margin: '0 auto', background: 'var(--surface)', borderRadius: '28px 28px 0 0',
          padding: '10px 20px calc(var(--safe-bottom) + 24px)', maxHeight: '90%', overflowY: 'auto', overflowX: 'hidden', boxSizing: 'border-box',
          animation: 'slideUp var(--dur-med) var(--ease-spring-out)',
        }}
      >
        <div style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--handle)', margin: '0 auto 14px' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>{label}</h2>
          <button type="button" onClick={onClose} aria-label={t('action.close')} style={roundButton}>
            <IconX size={15} stroke={2} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'grid', gap: 6, marginBottom: 12, minWidth: 0 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{label}</span>
      {children}
    </div>
  );
}

/** A small iOS-style switch row. */
export function SwitchRow({ on, onChange, title, hint }: { on: boolean; onChange: (v: boolean) => void; title: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 14px', borderRadius: 14, border: 'none', background: 'var(--surface-sunken)', cursor: 'pointer', color: 'var(--text)', textAlign: 'left', marginBottom: 12 }}>
      <span style={{ flex: 1, display: 'grid', gap: 2 }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
        {hint && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{hint}</span>}
      </span>
      <span aria-hidden style={{ width: 42, height: 26, borderRadius: 13, background: on ? 'var(--q10)' : 'var(--handle)', position: 'relative', flex: 'none', transition: 'background var(--dur-fast)' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 19 : 3, width: 20, height: 20, borderRadius: 10, background: 'var(--knob)', transition: 'left var(--dur-fast)' }} />
      </span>
    </button>
  );
}

export const roundButton: CSSProperties = {
  width: 30, height: 30, borderRadius: 15, border: 'none', cursor: 'pointer',
  background: 'var(--surface-sunken)', color: 'var(--text-muted)', display: 'grid', placeItems: 'center',
};
export const pill: CSSProperties = {
  height: 44, borderRadius: 14, cursor: 'pointer', fontWeight: 700, fontSize: 14,
  border: '1.5px solid var(--line)', background: 'transparent', color: 'var(--text)',
};
export const mainButton: CSSProperties = { ...pill, width: '100%', height: 50, border: 'none', background: 'var(--q10)', color: 'var(--on-accent)' };
export const input: CSSProperties = {
  height: 44, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--text)', padding: '0 12px', fontSize: 16, minWidth: 0, width: '100%', boxSizing: 'border-box',
};
export const card: CSSProperties = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 18, padding: 16 };
