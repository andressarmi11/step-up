import { brandFor, type Brand } from '@/domain/brands/brands';
import { CategoryAvatar } from './CategoryIcon';

/** A known brand's tile: its mark on its color, drawn here (no external logos). */
export function BrandTile({ brand, size = 38 }: { brand: Brand; size?: number }) {
  const len = brand.mark.length;
  const font = len <= 1 ? 0.5 : len === 2 ? 0.36 : len === 3 ? 0.3 : 0.25;
  return (
    <span
      aria-hidden
      data-brand={brand.id}
      style={{
        flex: 'none', width: size, height: size, borderRadius: Math.round(size * 0.26),
        display: 'grid', placeItems: 'center', background: brand.bg, color: brand.fg,
        fontSize: Math.round(size * font), fontWeight: 800, letterSpacing: len > 2 ? '-0.03em' : 0,
        lineHeight: 1, fontFamily: 'var(--font-ui)',
        boxShadow: 'inset 0 0 0 0.5px color-mix(in srgb, var(--text) 12%, transparent)',
      }}
    >
      {brand.mark}
    </span>
  );
}

/**
 * The row's avatar: the brand's tile when the concept names a known one
 * (Netflix, Uber, Rappi…), otherwise the category's.
 */
export function MovementAvatar({ concept, icon, color, size = 38 }: {
  concept: string | undefined;
  icon: string | undefined;
  color: string;
  size?: number;
}) {
  const brand = brandFor(concept);
  return brand ? <BrandTile brand={brand} size={size} /> : <CategoryAvatar icon={icon} color={color} size={size} />;
}
