import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';

/**
 * unslop (1.46.0): every "atrás" and "ver más" draws the same line icon from
 * the app's set (Tabler), never the ‹ › characters, which changed size and
 * weight with the font around them.
 */
export function Chevron({ dir, size = 18 }: { dir: 'left' | 'right'; size?: number }) {
  const Icon = dir === 'left' ? IconChevronLeft : IconChevronRight;
  return <Icon size={size} stroke={2} aria-hidden style={{ flex: 'none', verticalAlign: '-0.2em' }} />;
}
