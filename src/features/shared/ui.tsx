/**
 * Small pieces the shared-account screens share (prototypes 1a and 6a):
 * avatars, the account's icon, chips, the segmented control, the stepper.
 * Colours are the app's tokens, so both themes work.
 */
import type { CSSProperties, ReactNode } from 'react';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import type { SharedGroup, SharedGroupType } from '@/domain/shared/types';
import { DEFAULT_CATEGORIES } from '@/domain/seed/defaultCategories';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';

export const USERS_ICON = 'M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2 M16 3.13a4 4 0 0 1 0 7.75 M21 21v-2a4 4 0 0 0 -3 -3.85';
export const SETTLE_ICON = 'M7 10h14l-4 -4 M17 14h-14l4 4';
export const CHECK_ICON = 'M5 12l5 5l10 -10';

const PALETTE = [
  'var(--cat-hogar)', 'var(--cat-salud)', 'var(--cat-alimentacion)', 'var(--cat-entretenimiento)',
  'var(--cat-educacion)', 'var(--cat-suscripciones)', 'var(--cat-viajes)', 'var(--cat-servicios)',
];

/** Me in the brand colour, everyone else in a steady colour by their place in the account. */
/** "1 persona" / "3 personas". */
export function peopleText(t: (key: TextKey) => string, n: number): string {
  return n === 1 ? t('shared.peopleOne') : fill(t('shared.people'), { n });
}

export function memberColor(group: SharedGroup, memberId: string): string {
  if (memberId === group.meId) return 'var(--q10)';
  const others = group.members.filter((m) => m.id !== group.meId);
  const i = Math.max(0, others.findIndex((m) => m.id === memberId));
  return PALETTE[i % PALETTE.length]!;
}

export function initial(name: string): string {
  return (name.trim().charAt(0) || '?').toUpperCase();
}

export function Avatar({ name, color, size = 32, ring }: { name: string; color: string; size?: number; ring?: string }) {
  return (
    <span
      aria-hidden
      style={{
        width: size, height: size, borderRadius: '50%', flex: 'none', display: 'grid', placeItems: 'center',
        fontSize: Math.round(size * 0.4), fontWeight: 700,
        background: `color-mix(in srgb, ${color} 20%, var(--surface))`, color,
        ...(ring ? { border: `2px solid ${ring}` } : {}),
      }}
    >
      {initial(name)}
    </span>
  );
}

export const TYPE_LOOK: Record<SharedGroupType, { icon: string; color: string }> = {
  hogar: { icon: 'home', color: 'var(--cat-hogar)' },
  viaje: { icon: 'travel', color: 'var(--cat-viajes)' },
  comida: { icon: 'food', color: 'var(--cat-alimentacion)' },
  salida: { icon: 'entertainment', color: 'var(--cat-entretenimiento)' },
  otro: { icon: 'subscriptions', color: 'var(--cat-suscripciones)' },
};

export function categoryLook(key: string): { icon: string; color: string; defaultName: string } {
  const c = DEFAULT_CATEGORIES.find((x) => x.id === `cat-${key}`);
  return {
    icon: c?.icon ?? 'other',
    color: c && key !== 'otros' ? `var(--cat-${key})` : 'var(--text-muted)',
    defaultName: c?.name ?? key,
  };
}

export function Tile({ icon, color, size = 44, radius = 12 }: { icon: string; color: string; size?: number; radius?: number }) {
  return (
    <span
      aria-hidden
      style={{
        width: size, height: size, borderRadius: radius, flex: 'none', display: 'grid', placeItems: 'center',
        background: `color-mix(in srgb, ${color} 16%, var(--surface))`, color,
      }}
    >
      <CategoryIcon icon={icon} size={Math.round(size * 0.5)} />
    </span>
  );
}

export function SvgIcon({ d, size = 20, stroke = 1.8 }: { d: string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function SectionLabel({ children, first = false }: { children: ReactNode; first?: boolean }) {
  return (
    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-faint)', margin: first ? '0 4px 8px' : '22px 4px 8px' }}>
      {children}
    </div>
  );
}

/** Esencial: white cards on the gray page, no outline (the contrast is the edge). */
export const card: CSSProperties = {
  background: 'var(--surface)', border: 'none', borderRadius: 20, overflow: 'hidden',
};

export const inputStyle: CSSProperties = {
  width: '100%', boxSizing: 'border-box', height: 46, borderRadius: 14, border: '1px solid var(--line-strong)',
  background: 'var(--surface)', color: 'var(--text)', fontSize: 17, padding: '0 14px', outline: 'none', fontFamily: 'inherit',
};

export function Chip({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={label}
      style={{
        minHeight: 38, padding: '0 12px 0 6px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 7,
        border: `1px solid ${on ? 'var(--q10)' : 'var(--line-strong)'}`,
        background: on ? 'var(--q10-soft)' : 'var(--surface)',
        color: 'var(--text)', fontWeight: 600, fontSize: 15, cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: Array<[T, string]>; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      style={{
        display: 'grid', gridTemplateColumns: `repeat(${options.length}, 1fr)`, background: 'var(--surface)',
        border: '1px solid var(--line)', borderRadius: 14, padding: 3,
      }}
    >
      {options.map(([k, l]) => {
        const on = k === value;
        return (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(k)}
            style={{
              minHeight: 34, border: 'none', borderRadius: 9, cursor: 'pointer', fontWeight: 600, fontSize: 13,
              background: on ? 'var(--line-strong)' : 'transparent', color: on ? 'var(--text)' : 'var(--text-faint)',
            }}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({ value, onDec, onInc, minWidth = 86, decLabel, incLabel }: {
  value: string; onDec: () => void; onInc: () => void; minWidth?: number; decLabel: string; incLabel: string;
}) {
  const btn: CSSProperties = {
    width: 32, height: 32, border: 'none', borderRadius: 9, background: 'var(--surface-sunken)', cursor: 'pointer',
    fontSize: 17, color: 'var(--text)',
  };
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'var(--paper)', borderRadius: 14, padding: 3, flex: 'none' }}>
      <button type="button" aria-label={decLabel} onClick={onDec} style={btn}>−</button>
      <span className="figures" style={{ minWidth, textAlign: 'center', fontWeight: 700, fontSize: 15 }}>{value}</span>
      <button type="button" aria-label={incLabel} onClick={onInc} style={btn}>+</button>
    </span>
  );
}

export function CheckCircle({ on, onClick, label }: { on: boolean; onClick?: () => void; label: string }) {
  const style: CSSProperties = {
    width: 26, height: 26, borderRadius: 999, flex: 'none', display: 'grid', placeItems: 'center', padding: 0,
    border: `1.5px solid ${on ? 'var(--q10)' : 'var(--handle)'}`,
    background: on ? 'var(--q10)' : 'transparent', color: on ? 'var(--on-accent)' : 'transparent',
    cursor: onClick ? 'pointer' : 'default',
  };
  const icon = <SvgIcon d={CHECK_ICON} size={14} stroke={3} />;
  if (!onClick) return <span aria-hidden style={style}>{icon}</span>;
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={onClick} style={style}>
      {icon}
    </button>
  );
}

export function TextButton({ onClick, children, tone = 'q10' }: { onClick: () => void; children: ReactNode; tone?: 'q10' | 'danger' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: 'none', background: 'none', padding: '6px 0', cursor: 'pointer', fontWeight: 600, fontSize: 13,
        color: tone === 'danger' ? 'var(--danger-text)' : 'var(--q10-text)',
      }}
    >
      {children}
    </button>
  );
}

export const primaryButton = (enabled: boolean): CSSProperties => ({
  minHeight: 52, borderRadius: 14, border: 'none', fontWeight: 700, fontSize: 17,
  background: enabled ? 'var(--q10)' : 'var(--surface-sunken)',
  color: enabled ? 'var(--on-accent)' : 'var(--text-faint)',
  cursor: enabled ? 'pointer' : 'default',
});

export const ghostButton: CSSProperties = {
  minHeight: 42, padding: '0 18px', borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none',
  fontWeight: 600, fontSize: 15, cursor: 'pointer', color: 'var(--text)',
};
