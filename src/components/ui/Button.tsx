import type { ButtonHTMLAttributes, CSSProperties } from 'react';

/**
 * The app's button (design review 2026-11-10, lot 6). One blue for the main
 * action, a quiet secondary, a text one, and red only as text, to delete.
 * New screens use this instead of a style written by hand.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger';

const BASE: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46, padding: '0 18px',
  borderRadius: 14, border: 'none', font: 'inherit', fontSize: 'var(--fs-15)', fontWeight: 600, cursor: 'pointer',
};

const VARIANT: Record<ButtonVariant, CSSProperties> = {
  primary: { background: 'var(--action)', color: 'var(--on-action)' },
  secondary: { background: 'var(--surface-sunken)', color: 'var(--text)' },
  text: { background: 'none', color: 'var(--q10-text)', padding: '0 4px' },
  danger: { background: 'none', color: 'var(--danger-text)', padding: '0 4px' },
};

export function buttonStyle(variant: ButtonVariant = 'primary', full = false): CSSProperties {
  return { ...BASE, ...VARIANT[variant], ...(full ? { width: '100%', minHeight: 50, fontSize: 'var(--fs-17)' } : {}) };
}

export function Button({ variant = 'primary', full = false, style, disabled, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  /** Full width and a little taller: the main action at the bottom of a sheet. */
  full?: boolean;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      style={{ ...buttonStyle(variant, full), ...(disabled ? { opacity: 0.45, cursor: 'default' } : {}), ...style }}
      {...rest}
    />
  );
}
