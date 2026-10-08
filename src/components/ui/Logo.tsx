import { useId } from 'react';

/**
 * The brand (10d, "Área de crecimiento"): the whole icon is an area chart —
 * a curve that climbs from corner to corner, with a gradient fill below it
 * and a dot on "where you are today". Blue area and amber line: the same two
 * colors the app uses to tell the 10th's pay period apart from the 25th's
 * (see tokens.css), so the brand doesn't debut a new palette.
 *
 * The icon IS a tile (a 24×24 rect with rx 5.5), so next to the "Step up"
 * wordmark it never sits loose. Variants (only the colors change):
 * - no `variant`: follows the theme through the --logo-* tokens in
 *   tokens.css (white tile with a hairline border in light, #151922 in dark).
 * - 'dark' | 'blue' | 'light': fixed colors, the same as the app icon PNGs.
 *
 * It's inline SVG and not a .png: it scales to any size without looking
 * blurry, it follows the theme on its own and it doesn't add one more file to
 * request over the network. The .png files in public/icons — which ARE
 * needed, because the manifest and iOS don't accept SVG — are generated from
 * the same geometry with `node scripts/generar-iconos.mjs`. If you touch the
 * geometry here, touch it there too.
 */
export type LogoVariant = 'dark' | 'blue' | 'light';

interface LogoColors { bg: string; area: string; line: string; ring: string; border: string }

const VARIANTS: Record<LogoVariant | 'theme', LogoColors> = {
  dark: { bg: '#0B0D12', area: '#6B8AFF', line: '#FFB340', ring: '#0B0D12', border: 'none' },
  blue: { bg: '#2F4FE0', area: '#FFFFFF', line: '#FFB340', ring: '#2F4FE0', border: 'none' },
  light: { bg: '#FFFFFF', area: '#2F4FE0', line: '#F29A0B', ring: '#FFFFFF', border: 'none' },
  theme: {
    bg: 'var(--logo-bg)', area: 'var(--logo-area)', line: 'var(--logo-line)',
    ring: 'var(--logo-bg)', border: 'var(--logo-border)',
  },
};

const CURVE = 'M0 19.5C4 19 6 15 10 14.5S15 9.5 18.5 8.6S22 5 24 4.2';

export function Logo({ size = 24, title, variant }: {
  size?: number;
  /**
   * @deprecated The 10d logo is always a tile; kept so older callers compile.
   * It has no effect.
   */
  tile?: boolean;
  /** If it's shown alongside the "Step up" text, leave it empty: it's decorative. */
  title?: string;
  /** Fixed colors. Leave it empty to follow the light/dark theme. */
  variant?: LogoVariant;
}) {
  // useId() returns ":r0:"-style ids; colons are valid in an id but break the
  // url(#…) reference in some engines, so they're stripped.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `su-clip-${uid}`;
  const fillId = `su-fill-${uid}`;
  const c = VARIANTS[variant ?? 'theme'];

  const a11y = title
    ? ({ role: 'img' as const, 'aria-label': title })
    : ({ 'aria-hidden': true as const, focusable: 'false' as const });

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: 'block', flexShrink: 0 }} {...a11y}>
      <defs>
        <clipPath id={clipId}><rect width="24" height="24" rx="5.5" /></clipPath>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.area} stopOpacity=".95" />
          <stop offset="1" stopColor={c.area} stopOpacity=".15" />
        </linearGradient>
      </defs>
      <rect width="24" height="24" rx="5.5" fill={c.bg} />
      <g clipPath={`url(#${clipId})`}>
        <path d="M0 6H24M0 12H24M0 18H24" stroke={c.area} strokeWidth=".4" opacity=".25" />
        <path d={`${CURVE}V24H0Z`} fill={`url(#${fillId})`} />
        <path d={CURVE} fill="none" stroke={c.line} strokeWidth="1.7" />
        {/* Hairline border (light theme only): a 2px non-scaling stroke whose
            outer half the clip eats, so 1px shows at any size. */}
        {c.border !== 'none' && (
          <rect width="24" height="24" rx="5.5" fill="none" stroke={c.border}
            strokeWidth="2" vectorEffect="non-scaling-stroke" />
        )}
      </g>
      <circle cx="18.5" cy="8.6" r="2.2" fill={c.ring} />
      <circle cx="18.5" cy="8.6" r="1.4" fill={c.line} />
    </svg>
  );
}
