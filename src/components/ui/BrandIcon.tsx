import { brandFor, type Brand } from '@/domain/brands/brands';
import { CategoryAvatar } from './CategoryIcon';

/** A known brand's tile: its mark on its color, drawn here (no external logos). */
export function BrandTile({ brand, size = 38 }: { brand: Brand; size?: number }) {
  const len = brand.mark.length;
  const font = len <= 1 ? 0.5 : len === 2 ? 0.36 : len === 3 ? 0.3 : 0.25;
  // Design review 2026-11-10: the brand keeps its colours, inside the same soft
  // tile as the category icons, so the column of icons doesn't jump.
  const inner = Math.round(size * 0.68);
  return (
    <span
      aria-hidden
      data-brand={brand.id}
      style={{
        flex: 'none', width: size, height: size, borderRadius: Math.round(size * 0.3),
        display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)',
      }}
    >
      <span style={{
        width: inner, height: inner, borderRadius: Math.round(inner * 0.28),
        display: 'grid', placeItems: 'center', background: brand.bg, color: brand.fg,
        fontSize: Math.round(inner * font), fontWeight: 600, letterSpacing: len > 2 ? '-0.03em' : 0,
        lineHeight: 1, fontFamily: 'var(--font-ui)',
      }}>
        {brand.mark}
      </span>
    </span>
  );
}

/**
 * The row's avatar: the brand's tile when the concept names a known one
 * (Netflix, Uber, Rappi…), otherwise the category's.
 */
export function MovementAvatar({ concept, icon, color, size = 38, neutral = false }: {
  concept: string | undefined;
  icon: string | undefined;
  color: string;
  size?: number;
  neutral?: boolean;
}) {
  const brand = brandFor(concept);
  return brand ? <BrandTile brand={brand} size={size} /> : <CategoryAvatar icon={icon} color={color} size={size} neutral={neutral} />;
}
