import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/i18n/language';

/**
 * Confirmation for critical actions (docs/DIALOGOS.md): a floating bottom
 * sheet, or a centred dialog only for "leave without saving". Cancelar on
 * the left, the action on the right, coloured by what it does: red loses
 * data, blue moves money, amber recalculates. Reversible actions never get
 * one (they get a toast with Deshacer instead).
 *
 * Use it through `useConfirm()`: `if (await confirm({...})) remove()`.
 */
export type ConfirmTone = 'neg' | 'q10' | 'q25' | 'pos';
export interface ConfirmRow {
  label: string;
  value: ReactNode;
  /** Only when the colour means something. */
  tone?: 'pos' | 'neg' | 'q25';
}
export interface ConfirmOptions {
  variant?: 'sheet' | 'center';
  tone?: ConfirmTone;
  icon?: ReactNode;
  /** Colour of the icon circle when it differs from the action's (Descartar: blue action, amber "!"). */
  iconTone?: ConfirmTone;
  title: string;
  body?: ReactNode;
  rows?: ConfirmRow[];
  confirmLabel: string;
  cancelLabel?: string;
  /** Three options (Descartar): stacked under the main one, Cancelar as text. */
  extraActions?: Array<{ key: string; label: string }>;
}

const TONE: Record<ConfirmTone, string> = { neg: 'var(--danger)', q10: 'var(--q10)', q25: 'var(--q25)', pos: 'var(--positive)' };
const ROW_TONE = { pos: 'var(--positive-text)', neg: 'var(--danger-text)', q25: 'var(--q25-text)' } as const;
const FOCUSABLES = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/** The sheet itself. `onResult` gets 'confirm', an extra action's key, or null for Cancelar. */
export function ConfirmSheet({ options, onResult, children, busy = false }: {
  options: ConfirmOptions;
  onResult: (choice: string | null) => void;
  /** Extra content under the summary (the logout's "wipe this phone" checkbox). */
  children?: ReactNode;
  busy?: boolean;
}) {
  const t = useT();
  const { variant = 'sheet', tone = 'neg', icon, iconTone = tone, title, body, rows, confirmLabel, extraActions } = options;
  const cancelLabel = options.cancelLabel ?? t('action.cancel');
  const center = variant === 'center';
  // Two buttons side by side, the same width. If either label doesn't fit
  // (long words, English, big text) they stack instead of running into each
  // other (Root, 2026-12-10: "que no queden sobrepuestos").
  const [narrow, setNarrow] = useState(false);
  const stacked = !!extraActions?.length || narrow;
  const flexOf = stacked ? 'none' : undefined;
  const ref = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef(onResult);
  useEffect(() => { resultRef.current = onResult; });
  const [titleId] = useState(() => `cf-${Math.random().toString(36).slice(2)}`);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // Red actions start on Cancelar, so a stray Enter doesn't delete.
    (tone === 'neg' || stacked ? cancelRef.current : confirmRef.current)?.focus({ preventScroll: true });
    // On window, in the capture phase: before the useDialogo of the sheet
    // underneath (on document), so Escape closes only this one.
    function onKey(e: KeyboardEvent) {
      const node = ref.current;
      if (!node) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        resultRef.current(null);
        return;
      }
      if (e.key !== 'Tab') {
        // Shortcuts of the screen underneath (⌫ discards in Por revisar)
        // don't fire; a button's own Enter/Space is a default action and still works.
        e.stopPropagation();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const list = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLES));
      if (!list.length) return;
      const i = list.indexOf(document.activeElement as HTMLElement);
      list[i === -1 ? 0 : (i + (e.shiftKey ? -1 : 1) + list.length) % list.length]!.focus();
    }
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [tone, stacked]);

  useLayoutEffect(() => {
    if (narrow || extraActions?.length) return;
    const over = [cancelRef.current, confirmRef.current].some((b) => b && b.scrollWidth > b.clientWidth + 1);
    if (over) setNarrow(true);
  }, [narrow, extraActions, confirmLabel, cancelLabel]);

  const pill = (h: number) => ({
    height: h, borderRadius: h / 2, fontSize: 'var(--fs-15)', cursor: 'pointer', padding: '0 14px',
  });
  const cancelStyle = { ...pill(center ? 46 : 50), flex: flexOf ?? '1 1 0', minWidth: 0, whiteSpace: 'nowrap' as const, border: '1px solid var(--line-strong)', background: 'var(--surface-sunken)', color: 'var(--text)', fontWeight: 600 };
  // The action's colour says what it does (DIALOGOS.md, prototype 2026-12-10): red deletes, amber
  // recalculates, otherwise the look's action colour (indigo, or ink in Grafito).
  const fill = tone === 'neg' ? 'var(--danger-fill)' : tone === 'q25' ? 'var(--q25-fill)' : 'var(--action)';
  const ink = tone === 'neg' || tone === 'q25' ? 'var(--on-accent)' : 'var(--on-action)';
  const actionStyle = { ...pill(center ? 46 : 50), flex: flexOf ?? '1 1 0', minWidth: 0, whiteSpace: 'nowrap' as const, border: 'none', background: fill, color: ink, fontWeight: 600 };

  return (
    <div
      onClick={() => { if (!busy) onResult(null); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 90, background: 'var(--scrim)',
        display: 'flex', alignItems: center ? 'center' : 'flex-end', justifyContent: 'center',
        padding: center ? 24 : '0 10px calc(var(--safe-bottom) + 10px)',
        animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        data-sheet
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: center ? 360 : 480, background: 'var(--surface)', color: 'var(--text)',
          border: '1px solid var(--line)', borderRadius: 20,
          padding: center ? '22px 20px 18px' : '10px 20px 20px', textAlign: 'center',
          maxHeight: 'calc(100dvh - 40px)', overflowY: 'auto',
          animation: `${center ? 'dialogIn' : 'slideUp'} var(--dur-med) var(--ease-spring-out)`,
        }}
      >
        {!center && <div aria-hidden style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--line-strong)', margin: '0 auto 18px' }} />}
        {icon && (
          <div aria-hidden style={{
            width: 44, height: 44, borderRadius: 999, display: 'grid', placeItems: 'center', margin: '0 auto 14px',
            background: `color-mix(in srgb, ${TONE[iconTone]} 14%, var(--surface))`, color: TONE[iconTone],
            fontSize: 'var(--fs-22)', fontWeight: 600,
          }}>{icon}</div>
        )}
        <h2 id={titleId} style={{ margin: 0, fontSize: 'var(--fs-22)', fontWeight: 600, letterSpacing: '-.02em' }}>{title}</h2>
        {body && <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-15)', lineHeight: 1.45, color: 'var(--text-muted)' }}>{body}</p>}
        {!!rows?.length && (
          <div style={{
            marginTop: 14, border: '1px solid var(--line)', background: 'var(--surface-sunken)', borderRadius: 14,
            overflow: 'hidden', fontSize: 'var(--fs-15)', fontVariantNumeric: 'tabular-nums', textAlign: 'left',
          }}>
            {rows.map((r, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '11px 14px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
                <span style={{ color: 'var(--text-muted)' }}>{r.label}</span>
                <span style={{ fontWeight: 600, textAlign: 'right', color: r.tone ? ROW_TONE[r.tone] : 'var(--text)' }}>{r.value}</span>
              </div>
            ))}
          </div>
        )}
        {children}
        {stacked ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 20 }}>
            <button ref={confirmRef} type="button" disabled={busy} onClick={() => onResult('confirm')} style={actionStyle}>{busy ? t('auth.oneMoment') : confirmLabel}</button>
            {(extraActions ?? []).map((a) => (
              <button key={a.key} type="button" disabled={busy} onClick={() => onResult(a.key)} style={cancelStyle}>{a.label}</button>
            ))}
            {extraActions?.length ? (
              <button ref={cancelRef} type="button" onClick={() => onResult(null)} style={{ flex: 'none', height: 44, border: 'none', background: 'none', color: 'var(--text-muted)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer' }}>
                {cancelLabel}
              </button>
            ) : (
              <button ref={cancelRef} type="button" disabled={busy} onClick={() => onResult(null)} style={cancelStyle}>{cancelLabel}</button>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 10, marginTop: center ? 18 : 20 }}>
            <button ref={cancelRef} type="button" disabled={busy} onClick={() => onResult(null)} style={cancelStyle}>{cancelLabel}</button>
            <button ref={confirmRef} type="button" disabled={busy} onClick={() => onResult('confirm')} style={actionStyle}>
              {busy ? t('auth.oneMoment') : confirmLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* One sheet at a time, from anywhere: like showToast, the screen that asks
   may be inside another sheet. ConfirmHost (AppLayout) draws it. */
type Pending = { options: ConfirmOptions; resolve: (choice: string | null) => void };
const listeners = new Set<(p: Pending | null) => void>();
let current: Pending | null = null;

function publish(p: Pending | null) {
  current = p;
  for (const l of listeners) l(p);
}

/** Asks and resolves with 'confirm', an extra action's key, or null. */
export function choose(options: ConfirmOptions): Promise<string | null> {
  current?.resolve(null);
  // No host (a test rendering a lone screen): nothing can be asked, so nothing happens.
  if (!listeners.size) return Promise.resolve(null);
  return new Promise((resolve) => publish({ options, resolve }));
}

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return choose(options).then((c) => c === 'confirm');
}

/** `const confirm = useConfirm(); if (await confirm({...})) deleteTx(id)`. */
export function useConfirm() {
  return confirmAction;
}

export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(current);
  useEffect(() => {
    listeners.add(setPending);
    return () => { listeners.delete(setPending); };
  }, []);
  if (!pending) return null;
  return (
    <ConfirmSheet
      key={pending.options.title}
      options={pending.options}
      onResult={(choice) => { publish(null); pending.resolve(choice); }}
    />
  );
}
