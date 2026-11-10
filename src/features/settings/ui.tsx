import { Children, isValidElement, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { IconTile } from '@/components/ui/IconTile';
import { Link, useLocation } from 'react-router-dom';
import { SettingsPanelContext } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';

/**
 * The building blocks of the grouped Settings list (redesign §7) and its
 * sub-screens: a titled group card, a 52px row, a stepper, an iOS switch and
 * a bottom sheet. One look for every Settings screen, so each sub-screen is
 * a thin layer over the logic it already had.
 */

/**
 * The grey explanation under a group. A long one shows two lines and
 * "Saber más" (design review 2026-11-10, less help text): nothing is removed.
 */
function GroupNote({ children }: { children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  const long = typeof children === 'string' && children.length > 130;
  if (!long) return <p style={noteStyle}>{children}</p>;
  return (
    <p style={noteStyle}>
      <span id={id} style={open ? undefined : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{children}</span>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} style={{ display: 'block', minHeight: 44, border: 'none', background: 'none', padding: 0, font: 'inherit', fontWeight: 600, color: 'var(--q10-text)', cursor: 'pointer' }}>
        {t(open ? 'action.showLess' : 'action.learnMore')}
      </button>
    </p>
  );
}

/** "Preferencias", "Cuenta"…: 13px/600 in --text-faint, then the card. */
export function SettingsGroup({ title, right, children, note, style, cardClassName }: {
  title?: string;
  /** Small text at the right of the title ("2 de 3"). */
  right?: ReactNode;
  children: ReactNode;
  /** 12px explanation under the card. */
  note?: ReactNode;
  style?: React.CSSProperties;
  /** A hook for layout CSS (e.g. two columns in the desktop panel). */
  cardClassName?: string;
}) {
  // Conditional rows come in as null/false: only real ones get a divider.
  const rows = Children.toArray(children);
  // Inside the desktop panel's card the lists sit on --paper, not on a
  // second card (prototype 2c).
  const inPanel = useContext(SettingsPanelContext);
  return (
    <section style={{ marginTop: title ? 0 : 22, ...style }}>
      {title && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '24px 16px 7px' }}>
          <h2 style={groupTitle}>{title}</h2>
          {right && <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-faint)' }}>{right}</span>}
        </div>
      )}
      <div className={cardClassName} style={inPanel ? { ...card, background: 'var(--paper)', borderRadius: 14 } : card}>
        {/* Esencial: iOS hairlines inset to the text (past the icon when the row has one). */}
        {rows.map((row, i) => (
          <div key={i} style={{ position: 'relative' }}>
            {i > 0 && (
              <span aria-hidden style={{
                position: 'absolute', top: 0, right: 0, left: isValidElement<{ icon?: unknown }>(row) && row.props.icon ? 57 : 16,
                borderTop: '0.5px solid var(--line-strong)', pointerEvents: 'none',
              }} />
            )}
            {row}
          </div>
        ))}
      </div>
      {note && <GroupNote>{note}</GroupNote>}
    </section>
  );
}

/** Esencial (iOS inset grouped list): titles as before 1.6.1, borderless white card, 12px corners. */
export const groupTitle: React.CSSProperties = {
  margin: 0, fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--text-faint)',
};
export const card: React.CSSProperties = {
  background: 'var(--surface)', border: 'none',
  borderRadius: 14, overflow: 'hidden',
};
export const noteStyle: React.CSSProperties = {
  margin: '7px 16px 0', fontSize: 'var(--text-xs)', color: 'var(--text-faint)', lineHeight: 1.45,
};

/**
 * One row: tinted 30px icon square, 16px label, value in --text-faint and a
 * chevron. A link when it opens a screen, a button when it opens a sheet.
 */
export function SettingsRow({ icon, tint = 'var(--text-muted)', label, value, to, onClick, danger, sub, chevron = true }: {
  icon?: ReactNode;
  tint?: string;
  label: string;
  value?: string;
  sub?: string;
  to?: string;
  onClick?: () => void;
  danger?: boolean;
  chevron?: boolean;
}) {
  const { pathname } = useLocation();
  const inner = (
    <>
      {icon && (
        <IconTile tint={tint}>{icon}</IconTile>
      )}
      <span style={{ flex: '1 0 auto', maxWidth: '100%', minWidth: 0, padding: sub ? '8px 0' : 0 }}>
        <span style={{ display: 'block', fontSize: 17, color: danger ? 'var(--danger-text)' : 'var(--text)', whiteSpace: value ? 'nowrap' : undefined }}>{label}</span>
        {sub && <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{sub}</span>}
      </span>
      {value && (
        <span style={{ flex: '0 1 auto', minWidth: 0, fontSize: 15, color: 'var(--text-faint)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'right' }}>{value}</span>
      )}
      {chevron && <RowChevron />}
    </>
  );
  // On desktop the list stays beside the open sub-screen (§9g 2c): the row
  // of the screen being shown is marked.
  const active = !!to && (pathname === to || pathname.startsWith(`${to}/`));
  if (to) {
    return (
      <Link
        to={to}
        className="row-hover"
        aria-current={active ? 'page' : undefined}
        style={{ ...rowStyle, background: active ? 'var(--surface-sunken)' : 'none' }}
      >
        {inner}
      </Link>
    );
  }
  return <button type="button" className="row-hover" onClick={onClick} style={rowStyle}>{inner}</button>;
}

/** The row's "›" (prototype: an 18px glyph in --text-dim). */
export function RowChevron() {
  return <span aria-hidden style={{ flex: 'none', color: 'var(--text-dim)', fontSize: 17, lineHeight: 1 }}>›</span>;
}

export const rowStyle: React.CSSProperties = {
  width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '0 16px', minHeight: 48,
  border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
  textDecoration: 'none', font: 'inherit',
};

/**
 * [− 10 +]. The middle is a real number input (typing works, and so do the
 * e2e that fill it), clamped on blur. The buttons move by `step`.
 */
export function Stepper({ value, onChange, label, min, max, step = 1, format, onValueClick, width = 32 }: {
  value: number;
  onChange: (v: number) => void;
  /** Accessible name of the input; the buttons are "{label}: menos / más". */
  label: string;
  min: number;
  max: number;
  step?: number;
  /** When set, the middle is read-only text ("500K") instead of an input. */
  format?: (v: number) => string;
  /** With `format`: the middle becomes a button (e.g. open the full sheet). */
  onValueClick?: () => void;
  width?: number;
}) {
  const t = useT();
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));

  function commit() {
    const n = Number(text);
    const next = Number.isFinite(n) && text.trim() !== '' ? clamp(Math.round(n)) : value;
    setText(String(next));
    if (next !== value) onChange(next);
  }

  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'var(--paper)', borderRadius: 14, padding: 3, flex: 'none' }}>
      <button
        type="button"
        aria-label={fill(t('set.stepLess'), { label })}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - step))}
        style={stepButton(value <= min)}
      >
        −
      </button>
      {format && onValueClick ? (
        <button type="button" className="figures" aria-label={label} onClick={onValueClick} style={{
          minWidth: width, textAlign: 'center', fontWeight: 700, fontSize: 'var(--text-sm)', border: 'none',
          background: 'none', color: 'var(--text)', cursor: 'pointer', padding: '0 2px', minHeight: 30,
        }}>
          {format(value)}
        </button>
      ) : format ? (
        <span className="figures" aria-label={label} style={{ minWidth: width, textAlign: 'center', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
          {format(value)}
        </span>
      ) : (
        <input
          type="number"
          inputMode="numeric"
          aria-label={label}
          min={min}
          max={max}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            // A value already in range applies as it's typed, so what depends
            // on it (a preview, a sheet's height) doesn't jump on blur. Out
            // of range waits for blur, which clamps it.
            const n = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isInteger(n) && n >= min && n <= max && n !== value) onChange(n);
          }}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          className="figures stepper-input"
          style={{
            width, minWidth: width, border: 'none', background: 'none', textAlign: 'center',
            color: 'var(--text)', fontWeight: 700, fontSize: 17, padding: 0,
          }}
        />
      )}
      <button
        type="button"
        aria-label={fill(t('set.stepMore'), { label })}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + step))}
        style={stepButton(value >= max)}
      >
        +
      </button>
    </span>
  );
}

function stepButton(disabled: boolean): React.CSSProperties {
  return {
    width: 32, height: 32, border: 'none', borderRadius: 9, background: 'var(--surface-sunken)',
    color: 'var(--text)', fontSize: 17, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1,
  };
}

/** iOS switch, 51×31. A button with role="switch" so it reads as one. */
export function Switch({ on, onChange, label, disabled }: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      style={{
        position: 'relative', width: 51, height: 31, borderRadius: 14, border: 'none', padding: 0, flex: 'none',
        background: on ? 'var(--positive)' : 'var(--line-strong)', cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1, transition: 'background var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <span style={{
        position: 'absolute', top: 2, left: 2, width: 27, height: 27, borderRadius: 14,
        background: 'var(--knob)', boxShadow: '0 2px 4px rgb(0 0 0 / .25)',
        transform: on ? 'translateX(20px)' : 'none', transition: 'transform .25s var(--ease-spring-out)',
      }} />
    </button>
  );
}

/** A labelled line inside a group: text on the left, a control on the right. */
export function ControlRow({ label, children, dot, badge }: {
  label: string;
  children: ReactNode;
  dot?: string;
  /** With `dot`: the text inside its color square (Cómo te pagan: the day, "10"). */
  badge?: string;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', minHeight: 50 }}>
      {dot && (
        <span aria-hidden className="figures" style={{
          minWidth: 24, height: 24, padding: '0 4px', boxSizing: 'border-box', borderRadius: 6, background: dot, flex: 'none',
          display: 'grid', placeItems: 'center', color: 'var(--on-accent)', fontSize: 13, fontWeight: 600,
        }}>
          {badge}
        </span>
      )}
      <span style={{ flex: 1, fontSize: 17 }}>{label}</span>
      {children}
    </div>
  );
}

/**
 * Bottom sheet: dim backdrop, 28px top radius, as tall as its content
 * (max: screen − 54px) with its own scroll. Traps the keyboard (useDialogo).
 */
export function BottomSheet({ label, onClose, children, zIndex = 60 }: {
  label: string;
  onClose: () => void;
  children: ReactNode;
  zIndex?: number;
}) {
  return <Sheet label={label} onClose={onClose} zIndex={zIndex} handle="var(--line-strong)">{children}</Sheet>;
}

/** Cancelar · title · Guardar pill (grey until the form is valid). */
export function SheetTopBar({ title, onCancel, onSave, canSave }: {
  title: string;
  onCancel: () => void;
  onSave: () => void;
  canSave: boolean;
}) {
  const t = useT();
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
      <button type="button" onClick={onCancel} style={{ border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--text-md)', cursor: 'pointer', padding: 0, minHeight: 'var(--tap)' }}>
        {t('action.cancel')}
      </button>
      <span style={{ fontWeight: 700, fontSize: 'var(--text-md)', textAlign: 'center' }}>{title}</span>
      <button
        type="button"
        onClick={onSave}
        disabled={!canSave}
        style={{
          // 34 px to the eye, 44 px to the finger (audit C-7): a clear border.
          border: '5px solid transparent', backgroundClip: 'padding-box', height: 44, padding: '0 16px', borderRadius: 999, fontWeight: 700,
          fontSize: 'var(--text-base)', cursor: canSave ? 'pointer' : 'not-allowed',
          background: canSave ? 'var(--q10)' : 'var(--surface-sunken)',
          color: canSave ? 'var(--on-accent)' : 'var(--text-faint)',
        }}
      >
        {t('action.save')}
      </button>
    </div>
  );
}

/** "+ Nueva …" under a list. Esencial: its own white row, accent text on the left (iOS). */
export function DashedButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      className="row-hover"
      onClick={onClick}
      style={{
        marginTop: 14, width: '100%', minHeight: 48, borderRadius: 14, border: 'none', padding: '0 16px',
        background: 'var(--surface)', fontWeight: 500, fontSize: 17, cursor: 'pointer', color: 'var(--q10-text)',
        textAlign: 'left', fontFamily: 'inherit',
      }}
    >
      {children}
    </button>
  );
}

/** The back link every Settings sub-screen carries. */
export function useSettingsBack() {
  const t = useT();
  return { label: t('nav.settings'), to: '/ajustes' };
}
