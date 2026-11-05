import { IconCheck, IconPencil, IconX } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { MovementAvatar } from '@/components/ui/BrandIcon';
import { formatMoney } from '@/domain/money/format';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { useSourceLine } from './InboxFields';
import type { Draft } from './review';
import type { InboxReview } from './useInboxReview';

/**
 * Buzón › Por revisar as a list (Esencial, option A, lámina 15): one row
 * each, with the merchant, where it came from and the amount. Swipe right
 * records that one alone (so does its ✓); swipe left shows Editar and
 * Descartar; a tap opens it to correct. "Anotar los N completos" records every complete one.
 */
export function InboxList({ review, onOpen }: { review: InboxReview; onOpen: (d: Draft) => void }) {
  const t = useT();
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <>
      <div data-testid="inbox-list" style={{ background: 'var(--surface-sunken)', borderRadius: 14, overflow: 'hidden', marginTop: 12 }}>
        {review.items.map((d, i) => (
          <SwipeRow
            key={d.entry.id}
            d={d}
            first={i === 0}
            review={review}
            revealed={opened === d.entry.id}
            onReveal={(on) => setOpened(on ? d.entry.id : null)}
            onOpen={() => onOpen(d)}
          />
        ))}
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-faint)', margin: '8px 4px 0', lineHeight: 1.4 }}>{t('inbox.listHint')}</p>
      {review.bulkCount >= 2 && (
        <button
          type="button"
          onClick={review.acceptAll}
          disabled={review.busy}
          style={{
            width: '100%', marginTop: 12, height: 50, borderRadius: 25, border: 'none', cursor: 'pointer',
            background: 'var(--q10)', color: 'var(--on-accent)', fontWeight: 600, fontSize: 16,
          }}
        >
          {fill(t('inbox.recordAllComplete'), { n: review.bulkCount })}
        </button>
      )}
    </>
  );
}

const REVEAL = 150;
const RECORD_AT = 80;

function SwipeRow({ d, first, review, revealed, onReveal, onOpen }: {
  d: Draft; first: boolean; review: InboxReview; revealed: boolean;
  onReveal: (on: boolean) => void; onOpen: () => void;
}) {
  const t = useT();
  const sourceLine = useSourceLine();
  const start = useRef<{ x: number; y: number; base: number } | null>(null);
  const moved = useRef(false);
  const [dx, setDx] = useState<number | null>(null);
  const canRecord = review.canAcceptItem(d);
  const offset = dx ?? (revealed ? -REVEAL : 0);
  const cat = d.categoryId ? review.categories.find((c) => c.id === d.categoryId) : undefined;
  const isIncome = d.type === 'income';
  const twin = review.twinOf(d) !== null;

  function down(e: React.PointerEvent) {
    start.current = { x: e.clientX, y: e.clientY, base: revealed ? -REVEAL : 0 };
    moved.current = false;
  }
  function move(e: React.PointerEvent) {
    const s = start.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    if (!moved.current && Math.abs(mx) < 8) return;
    if (!moved.current && Math.abs(e.clientY - s.y) > Math.abs(mx)) { start.current = null; return; }
    moved.current = true;
    const next = s.base + mx;
    setDx(Math.max(-REVEAL - 20, Math.min(canRecord ? 140 : 30, next)));
  }
  function up() {
    const s = start.current;
    start.current = null;
    if (!s || !moved.current) { setDx(null); return; }
    const x = dx ?? 0;
    setDx(null);
    if (x >= RECORD_AT && canRecord) { onReveal(false); review.accept(d); return; }
    onReveal(x <= -REVEAL / 2);
  }
  function tap() {
    if (moved.current) return;
    if (revealed) { onReveal(false); return; }
    onOpen();
  }

  const action: React.CSSProperties = {
    position: 'absolute', top: 0, bottom: 0, width: REVEAL / 2, border: 'none', cursor: 'pointer',
    display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 2, fontSize: 12, fontWeight: 600,
  };
  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderTop: first ? 'none' : '0.5px solid var(--line)' }}>
      {offset > 0 && (
        <span aria-hidden style={{ ...action, left: 0, width: Math.max(offset, 0), background: 'var(--positive)', color: 'var(--knob)' }}>
          <IconCheck size={18} stroke={2.6} />{t('inbox.record')}
        </span>
      )}
      <button type="button" tabIndex={revealed ? 0 : -1} onClick={onOpen} style={{ ...action, right: REVEAL / 2, background: 'var(--line-strong)', color: 'var(--text)' }}>
        <IconPencil size={18} stroke={2} />{t('inbox.edit')}
      </button>
      <button type="button" tabIndex={revealed ? 0 : -1} onClick={() => { onReveal(false); review.discard(d); }} style={{ ...action, right: 0, background: 'var(--danger)', color: 'var(--knob)' }}>
        <IconX size={18} stroke={2.4} />{t('inbox.discard')}
      </button>
      <div
        role="button"
        tabIndex={0}
        data-testid="inbox-row"
        aria-label={`${d.concept || t('inbox.missingConceptRow')} ${d.amount != null ? formatMoney(d.amount) : t('inbox.missingAmountRow')}`}
        onClick={tap}
        onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        style={{
          position: 'relative', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', minHeight: 62,
          background: 'var(--surface-sunken)', transform: `translateX(${offset}px)`, touchAction: 'pan-y',
          transition: dx === null ? 'transform var(--dur-med) var(--ease-spring-out)' : 'none', cursor: 'pointer', userSelect: 'none',
        }}
      >
        <MovementAvatar concept={d.concept} icon={cat?.icon ?? (isIncome ? 'salary' : 'other')} color={cat ? categoryColor(cat) : UNCATEGORIZED_COLOR} size={38} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {d.concept || t('inbox.missingConceptRow')}
          </span>
          <span style={{ display: 'block', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: d.missing ? 'var(--danger-text)' : 'var(--text-muted)' }}>
            {d.missing === 'amount' ? `${t('inbox.missingAmountRow')} · ${sourceLine(d)}` : twin ? t('inbox.betweenHint') : sourceLine(d)}
          </span>
        </span>
        {d.amount == null || d.missing ? (
          <span style={{ flex: 'none', height: 30, padding: '0 12px', borderRadius: 15, display: 'grid', placeItems: 'center', background: 'var(--surface)', fontSize: 13, fontWeight: 600 }}>
            {t('inbox.complete')}
          </span>
        ) : (
          <span className="figures" style={{ flex: 'none', fontSize: 16, fontWeight: 600, color: isIncome ? 'var(--positive-text)' : 'var(--text)' }}>
            {isIncome ? '+ ' : ''}{formatMoney(d.amount)}
          </span>
        )}
        {canRecord && (
          // F-4: Anotar without swiping, for a screen reader, a keyboard or
          // anyone who'd rather tap. Its own 44 px target.
          <button
            type="button"
            data-testid="inbox-row-record"
            aria-label={fill(t('inbox.recordRow'), { what: `${d.concept} ${formatMoney(d.amount ?? 0)}` })}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); review.accept(d); }}
            style={{
              flex: 'none', width: 44, height: 44, margin: '-4px -8px -4px -4px', border: 'none', background: 'none',
              display: 'grid', placeItems: 'center', cursor: 'pointer', padding: 0,
            }}
          >
            <span aria-hidden style={{ width: 30, height: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--positive)', color: 'var(--knob)' }}>
              <IconCheck size={17} stroke={2.8} />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
