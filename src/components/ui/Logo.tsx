import { useId } from 'react';
import { LOGO_DOT, LOGO_EYE, LOGO_SMILE, LOGO_WINK } from './logoMark';

/**
 * The brand (D1, "Guiño que sube", 1.2.0): a friendly face on a tile. One eye
 * open, the other winking, and a smile that climbs to the right and ends in
 * an amber dot, the "where you are today" dot of the old area-chart logo.
 * Indigo and amber: the same two colors the app uses to tell the 10th's pay
 * period apart from the 25th's (see tokens.css).
 *
 * The icon IS a tile (a 100×100 rect with rx 23), so next to the "Step up"
 * wordmark it never sits loose. Variants (only the colors change):
 * - no `variant`: follows the theme through the --logo-* tokens in
 *   tokens.css (white tile with a hairline border in light, #151922 in dark).
 * - 'dark' | 'blue' | 'light': fixed colors, the same as the app icon PNGs
 *   ('blue' is the home-screen icon).
 *
 * It's inline SVG and not a .png: it scales to any size without looking
 * blurry and follows the theme on its own. The .png files in public/icons,
 * Android and iOS — which ARE needed, because the manifest and the stores
 * don't accept SVG — are generated from the same geometry with
 * `node scripts/generar-iconos.mjs`. If you touch the geometry here, touch it
 * there too (and in public/favicon.svg, CashBillArt.tsx and
 * src/features/landing/assets/logo-stepup.svg).
 */
export type LogoVariant = 'dark' | 'blue' | 'light';

interface LogoColors { bg: string; face: string; dot: string; border: string }

const VARIANTS: Record<LogoVariant | 'theme', LogoColors> = {
  dark: { bg: '#0B0D12', face: '#6B8AFF', dot: '#FFB340', border: 'none' },
  blue: { bg: '#2F4FE0', face: '#FFFFFF', dot: '#FFB340', border: 'none' },
  light: { bg: '#FFFFFF', face: '#2F4FE0', dot: '#F29A0B', border: 'none' },
  theme: { bg: 'var(--logo-bg)', face: 'var(--logo-area)', dot: 'var(--logo-line)', border: 'var(--logo-border)' },
};

export function Logo({ size = 24, title, variant }: {
  size?: number;
  /**
   * @deprecated The logo is always a tile; kept so older callers compile.
   * It has no effect.
   */
  tile?: boolean;
  /** If it's shown alongside the "Step up" text, leave it empty: it's decorative. */
  title?: string;
  /** Fixed colors. Leave it empty to follow the light/dark theme. */
  variant?: LogoVariant;
}) {
  // useId() returns ":r0:"-style ids; colons break url(#…) in some engines.
  const clipId = `su-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const c = VARIANTS[variant ?? 'theme'];

  const a11y = title
    ? ({ role: 'img' as const, 'aria-label': title })
    : ({ 'aria-hidden': true as const, focusable: 'false' as const });

  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block', flexShrink: 0 }} {...a11y}>
      <defs><clipPath id={clipId}><rect width="100" height="100" rx="23" /></clipPath></defs>
      <rect width="100" height="100" rx="23" fill={c.bg} />
      {/* Hairline border (light theme only): a 2px non-scaling stroke whose
          outer half the clip eats, so 1px shows at any size. */}
      {c.border !== 'none' && (
        <rect width="100" height="100" rx="23" fill="none" stroke={c.border}
          strokeWidth="2" vectorEffect="non-scaling-stroke" clipPath={`url(#${clipId})`} />
      )}
      <circle {...LOGO_EYE} fill={c.face} />
      <g fill="none" stroke={c.face} strokeLinecap="round">
        <path d={LOGO_WINK} strokeWidth="6.5" />
        <path d={LOGO_SMILE} strokeWidth="9" />
      </g>
      <circle {...LOGO_DOT} fill={c.dot} />
    </svg>
  );
}

/** The ™ after the "Step up" wordmark (the trademark is being registered). */
export function TradeMark() {
  return (
    <sup aria-hidden="true" style={{ fontSize: '.5em', fontWeight: 600, opacity: .55, marginLeft: '.1em', verticalAlign: 'super', lineHeight: 0 }}>™</sup>
  );
}
