import { IconCheck, IconPencil, IconX } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { MovementAvatar } from '@/components/ui/BrandIcon';
import { formatMoney, formatSigned } from '@/domain/money/format';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { choose } from '@/components/ui/ConfirmSheet';
import { relativeDayLabel } from '@/components/ui/MiniCalendar';
import { todayISO } from '@/lib/todayISO';
import { useSourceLine } from './InboxFields';
import type { Draft } from './review';
import type { InboxReview } from './useInboxReview';
import { RuleSuggestion } from './InboxRules';

/**
 * Buzón › Por revisar as a list (Esencial, option A, lámina 15): one row
 * each, with the merchant, where it came from and the amount. Swipe right
 * records that one alone (so does its ✓); swipe left shows Editar and
 * Descartar; a tap opens it to correct. "Anotar los N completos" records every complete one.
 */
export function InboxList({ review, onOpen, onRule }: { review: InboxReview; onOpen: (d: Draft) => void; onRule?: (d: Draft) => void }) {
  const t = useT();
  const [opened, setOpened] = useState<string | null>(null);
  // The swipe is taught the first times only, not on every visit (design review 2026-11-10).
  const [hintSeen] = useState(listHintSeen);
  return (
    <>
      <div data-testid="inbox-list" style={{ overflow: 'hidden', marginTop: 8 }}>
        {review.items.map((d, i) => (
          <div key={d.entry.id}>
            <SwipeRow
              d={d}
              first={i === 0}
              review={review}
              revealed={opened === d.entry.id}
              onReveal={(on) => setOpened(on ? d.entry.id : null)}
              onOpen={() => onOpen(d)}
            />
            {onRule && <RuleSuggestion review={review} d={d} onCreate={() => onRule(d)} />}
          </div>
        ))}
      </div>
      {!hintSeen && <p style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)', margin: '8px 4px 0', lineHeight: 1.4 }}>{t('inbox.listHint')}</p>}
      {review.bulkCount >= 2 && (
        <button
          type="button"
          onClick={review.acceptAll}
          disabled={review.busy}
          style={{
            width: '100%', marginTop: 12, height: 50, borderRadius: 999, border: 'none', cursor: 'pointer',
            background: 'var(--action)', color: 'var(--on-action)', fontWeight: 600, fontSize: 'var(--fs-17)',
          }}
        >
          {fill(t('inbox.recordAllComplete'), { n: review.bulkCount })}
        </button>
      )}
    </>
  );
}

/** Shown on the first three visits to the list, then never again on this phone. */
function listHintSeen(): boolean {
  try {
    const n = Number(localStorage.getItem('stepup.inboxListHint') ?? 0);
    if (n >= 3) return true;
    localStorage.setItem('stepup.inboxListHint', String(n + 1));
  } catch { /* private mode: keep showing it */ }
  return false;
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
  const name = d.concept || t('inbox.missingConceptRow');
  const twin = review.twinOf(d) !== null;
  const cash = !twin && review.withdrawal(d);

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
    if (!moved.current) {
      // Once it's a swipe, keep the pointer: a finger that leaves the row still ends it.
      try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* not supported */ }
    }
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
    // Between accounts and retiros have their own answers in the detail.
    if (!canRecord || twin || cash) { onOpen(); return; }
    // A complete one opens its summary with Anotar (prototype 2026-12-10, DIALOGOS.md blue).
    void choose({
      tone: 'q10',
      title: name,
      rows: [
        { label: t('form.amount'), value: `${isIncome ? '+' : ''}${formatMoney(d.amount ?? 0, d.currency)}`, tone: isIncome ? 'pos' : undefined },
        { label: t('inbox.summaryDate'), value: relativeDayLabel(d.date, todayISO(), t) },
        { label: t('inbox.summaryFrom'), value: twin ? t('inbox.betweenHint') : cash ? t('inbox.cashRow') : sourceLine(d, false) },
        ...(cat ? [{ label: t('form.category'), value: cat.name }] : []),
      ],
      confirmLabel: d.status === 'pending' ? t('inbox.schedule') : t('inbox.record'),
      extraActions: [{ key: 'edit', label: t('inbox.edit') }],
    }).then((c) => {
      if (c === 'confirm') review.accept(d);
      else if (c === 'edit') onOpen();
    });
  }

  const action: React.CSSProperties = {
    position: 'absolute', top: 0, bottom: 0, width: REVEAL / 2, border: 'none', cursor: 'pointer',
    display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 2, fontSize: 'var(--fs-12)', fontWeight: 600,
  };
  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderTop: first ? 'none' : '0.5px solid var(--line)' }}>
      {offset > 0 && (
        <span aria-hidden style={{ ...action, left: 0, width: Math.max(offset, 0), background: 'var(--positive-fill)', color: 'var(--on-accent)' }}>
          <IconCheck size={18} stroke={2.6} />{t('inbox.record')}
        </span>
      )}
      {/* Hidden from screen readers until swiped: each names its movement (F-4). */}
      <button type="button" tabIndex={revealed ? 0 : -1} aria-hidden={!revealed} aria-label={fill(t('inbox.editOne'), { c: name })} onClick={onOpen} style={{ ...action, right: REVEAL / 2, background: 'var(--line-strong)', color: 'var(--text)' }}>
        <IconPencil size={18} stroke={2} />{t('inbox.edit')}
      </button>
      <button type="button" tabIndex={revealed ? 0 : -1} aria-hidden={!revealed} aria-label={fill(t('inbox.discardOne'), { c: name })} onClick={() => { onReveal(false); review.discard(d); }} style={{ ...action, right: 0, background: 'var(--danger-fill)', color: 'var(--on-accent)' }}>
        <IconX size={18} stroke={2.4} />{t('inbox.discard')}
      </button>
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        style={{
          position: 'relative', display: 'flex', alignItems: 'center', gap: 4, padding: '0 6px 0 0', minHeight: 62,
          background: 'var(--surface)', transform: `translateX(${offset}px)`, touchAction: 'pan-y',
          transition: dx === null ? 'transform var(--dur-med) var(--ease-spring-out)' : 'none', userSelect: 'none',
        }}
      >
        <div
          role="button"
          tabIndex={0}
          data-testid="inbox-row"
          aria-label={`${name}, ${d.amount != null ? formatSigned(d.amount, isIncome ? 1 : -1, d.currency) : t('inbox.missingAmountRow')}`}
          aria-description={t('inbox.rowHint')}
          onClick={tap}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
          style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 8px 10px 2px', minHeight: 62, boxSizing: 'border-box', cursor: 'pointer' }}
        >
        <MovementAvatar concept={d.concept} icon={cat?.icon ?? (isIncome ? 'salary' : 'other')} color={cat ? categoryColor(cat) : UNCATEGORIZED_COLOR} size={38} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 'var(--fs-17)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {d.concept || t('inbox.missingConceptRow')}
          </span>
          <span style={{ display: 'block', fontSize: 'var(--fs-12)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: d.missing ? 'var(--danger-text)' : 'var(--text-muted)' }}>
            {d.missing === 'amount' ? t('inbox.missingAmountRow') : twin ? t('inbox.betweenHint') : cash ? t('inbox.cashRow') : sourceLine(d, false)}
          </span>
        </span>
        {d.amount == null || d.missing ? (
          <span style={{ flex: 'none', padding: '0 8px', fontSize: 'var(--fs-15)', fontWeight: 600, color: 'var(--q10-text)' }}>
            {t('inbox.complete')}
          </span>
        ) : (
          <span className="figures" style={{ flex: 'none', fontSize: 'var(--fs-17)', fontWeight: 600, color: isIncome ? 'var(--positive-text)' : 'var(--text)' }}>
            {isIncome ? '+' : ''}{formatMoney(d.amount)}
          </span>
        )}
        </div>
        {/* One tap to record, so swiping is a shortcut and not the only way (F-4, WCAG 2.5.1).
            Beside the row, not inside it: a button can't live in a role="button". */}
        {canRecord && (
          <button
            type="button"
            data-testid="inbox-row-record"
            aria-label={d.status === 'pending' ? fill(t('inbox.scheduleOne'), { c: name }) : fill(t('inbox.recordRow'), { what: name })}
            disabled={review.busy}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => { onReveal(false); review.accept(d); }}
            style={{
              flex: 'none', width: 44, height: 44, borderRadius: 999, border: 'none', cursor: 'pointer', padding: 0,
              display: 'grid', placeItems: 'center', background: 'none',
            }}
          >
            <span aria-hidden style={{ width: 30, height: 30, borderRadius: 999, display: 'grid', placeItems: 'center', border: '1.5px solid var(--line-strong)', color: 'var(--text-muted)' }}>
              <IconCheck size={16} stroke={2.4} />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
