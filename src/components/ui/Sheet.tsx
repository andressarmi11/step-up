import type { CSSProperties, ReactNode } from 'react';
import { useVisualViewport } from '@/app/useVisualViewport';
import { useDialogo } from './useDialogo';

/**
 * The one bottom-sheet frame (audit C-6, F-5): every bottom sheet in the app
 * uses it. Focus kept inside and Escape (useDialogo), aria-modal, one veil,
 * and sized to what's visible so the button stays above the keyboard (C-4).
 * `padding`/`panelStyle` cover the sheets that lay out their own inside
 * (the "+" scrolls one part and pins its button); `handle={null}` for a
 * sheet that draws its handle inside that part.
 */
export function Sheet({
  label, onClose, children, zIndex = 60, maxHeight, handle = 'var(--handle)', handleGap = 12,
  padding = '10px 20px calc(var(--safe-bottom) + 24px)', panelStyle,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
  zIndex?: number;
  /** Defaults to the visible height minus 54 px. */
  maxHeight?: string | number;
  handle?: string | null;
  handleGap?: number;
  padding?: string;
  panelStyle?: CSSProperties;
}) {
  const ref = useDialogo(onClose);
  const box = useVisualViewport();
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, ...(box ? { top: box.top, height: box.height, bottom: 'auto' } : {}),
        background: 'color-mix(in srgb, black 45%, transparent)', display: 'flex', alignItems: 'flex-end', zIndex,
        animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <div data-sheet
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 560, margin: '0 auto', background: 'var(--surface)', borderRadius: '28px 28px 0 0',
          padding, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', boxSizing: 'border-box',
          maxHeight: maxHeight ?? (box ? box.height - 54 : 'calc(100dvh - 54px)'),
          animation: 'slideUp var(--dur-med) var(--ease-spring-out)',
          ...panelStyle,
        }}
      >
        {handle && <div aria-hidden style={{ width: 36, height: 5, borderRadius: 3, background: handle, margin: `0 auto ${handleGap}px` }} />}
        {children}
      </div>
    </div>
  );
}
