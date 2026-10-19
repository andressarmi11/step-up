import type { ReactNode } from 'react';
import { useState } from 'react';

/**
 * One line of chips (Índigo §0): categories, currencies, account types.
 * Centred when it fits; when it doesn't, the line scrolls sideways. It never
 * wraps and a chip never jumps: the outer box scrolls, the inner one is
 * `width: max-content; margin: 0 auto`, which centres without clipping the
 * start the way `justify-content: center` does.
 *
 * With `visible`, only that many show plus "Ver más"; the chosen one is
 * always on screen (in the last slot if it lies past the cut). "Ver más" only goes
 * away when tapped, and reveals the rest on the same line.
 */
export function ChipRow<T>({ items, keyOf, selected, onSelect, renderChip, visible, moreLabel, ariaLabel, testId }: {
  items: readonly T[];
  keyOf: (item: T) => string;
  selected: string | null;
  onSelect: (item: T) => void;
  /** Contents of a chip (icon, label); the chip itself is drawn here. */
  renderChip: (item: T, active: boolean) => ReactNode;
  visible?: number;
  moreLabel?: string;
  ariaLabel: string;
  testId?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const cut = !expanded && visible !== undefined && items.length > visible;
  let shown = cut ? items.slice(0, visible) : items;
  if (cut && selected !== null && !shown.some((i) => keyOf(i) === selected)) {
    const chosen = items.find((i) => keyOf(i) === selected);
    if (chosen !== undefined) shown = [...shown.slice(0, -1), chosen];
  }

  return (
    <div role="group" aria-label={ariaLabel} data-testid={testId} className="chip-row">
      <div className="chip-row-inner">
        {shown.map((item) => {
          const key = keyOf(item);
          const active = key === selected;
          return (
            <button key={key} type="button" aria-pressed={active} className="chip" data-active={active || undefined} onClick={() => onSelect(item)}>
              {renderChip(item, active)}
            </button>
          );
        })}
        {cut && (
          <button type="button" aria-expanded={false} className="chip chip-more" onClick={() => setExpanded(true)}>
            {moreLabel}
          </button>
        )}
      </div>
    </div>
  );
}
