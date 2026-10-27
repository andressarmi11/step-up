import { useId } from 'react';

const ROSETTE_ANGLES = [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165];

/**
 * The Efectivo card's bill look (guilloché lines, double frame and a rosette
 * with the app logo as watermark). Bill style only: no figures, seals or
 * serials, so it never passes for real money.
 */
export function CashBillArt({ ink }: { ink: string }) {
  const id = `guilloche-${useId().replace(/:/g, '')}`;
  return (
    <svg aria-hidden width="100%" height="100%" viewBox="0 0 340 216" preserveAspectRatio="xMaxYMid slice" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <defs>
        <pattern id={id} width="36" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-6)">
          <path d="M0 4.5 Q9 0 18 4.5 T36 4.5" fill="none" stroke={ink} strokeOpacity=".12" strokeWidth=".7" />
        </pattern>
      </defs>
      <rect width="340" height="216" fill={`url(#${id})`} />
      <rect x="7" y="7" width="326" height="202" rx="16" fill="none" stroke={ink} strokeOpacity=".3" />
      <rect x="11" y="11" width="318" height="194" rx="13" fill="none" stroke={ink} strokeOpacity=".18" strokeDasharray="2 3" />
      <g transform="translate(262 126)" fill="none" stroke={ink}>
        <circle r="24" strokeOpacity=".22" />
        <circle r="38" strokeOpacity=".16" />
        <circle r="62" strokeOpacity=".2" />
        <g strokeOpacity=".13" strokeWidth=".8">
          {ROSETTE_ANGLES.map((a) => <ellipse key={a} rx="60" ry="17" transform={`rotate(${a})`} />)}
        </g>
        {/* The app logo (Logo.tsx geometry), in the bill's ink. */}
        <g transform="translate(-18 -18) scale(1.5)" opacity=".3">
          <rect width="24" height="24" rx="5.5" strokeWidth=".8" />
          <path d="M0 19.5C4 19 6 15 10 14.5S15 9.5 18.5 8.6S22 5 24 4.2" strokeWidth="1.7" />
          <circle cx="18.5" cy="8.6" r="1.6" fill={ink} stroke="none" />
        </g>
      </g>
    </svg>
  );
}
