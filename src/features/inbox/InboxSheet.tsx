import { useEffect, useRef, useState } from 'react';
import { useDialogo } from '@/components/ui/useDialogo';
import { useVisualViewport } from '@/app/useVisualViewport';
import { InboxReviewed, InboxTabs } from './InboxReviewed';
import { InboxList } from './InboxList';
import { BetweenAccountsButton } from './BetweenAccounts';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { AllDone, InboxFields, NavPill, Segments, useSwipe } from './InboxFields';
import type { InboxReview } from './useInboxReview';

/**
 * Review, one at a time, on a phone or tablet (BANDEJA.md 3b,
 * BANDEJA-WEB.md): ‹ N de M › and tappable segments to move without
 * deciding, a swipe on the card too, everything corrected in place, and
 * "Anotar" off while the amount or the concept is missing. The desktop
 * draws the same review as a side panel (InboxPanel).
 */
export function InboxSheet({ review, initialView = 'list' }: {
  review: InboxReview;
  /** 'detail' opens straight on the current entry (the one-by-one card). */
  initialView?: 'list' | 'detail';
}) {
  const t = useT();
  const dialogRef = useDialogo(review.close);
  // Sized to what's visible: correcting the amount, the keyboard doesn't cover Anotar (F-5).
  const box = useVisualViewport();
  const swipe = useSwipe((dir) => review.move(dir));
  const d = review.current;
  const [tab, setTab] = useState<0 | 1>(0);
  // Esencial option A: Por revisar is a list; a tap opens that entry here to
  // correct it; ‹ › and a swipe move between entries there. Once one is
  // recorded or discarded (the queue shrinks), back to the list.
  const [detail, setDetail] = useState(initialView === 'detail' && !!d);
  const count = review.items.length;
  const lastCount = useRef(count);
  useEffect(() => {
    if (count < lastCount.current) setDetail(false);
    lastCount.current = count;
  }, [count]);
  const inDetail = tab === 0 && !!d && detail;
  const tabs = <InboxTabs tab={tab} pending={review.items.length} onTab={setTab} />;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('inbox.navTitle')}
      onClick={review.close}
      style={{
        position: 'fixed', inset: 0, ...(box ? { top: box.top, height: box.height, bottom: 'auto' } : {}),
        zIndex: 60, background: 'color-mix(in srgb, black 45%, transparent)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
        animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <div data-sheet
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 560, background: 'var(--surface)', borderRadius: '28px 28px 0 0',
          // While the undo toast shows it sits over the bottom of the sheet,
          // so the sheet makes room for it and the buttons stay above it.
          padding: `10px 18px calc(var(--safe-bottom) + ${review.toast ? 88 : 30}px)`,
          maxHeight: box ? box.height - 54 : 'calc(100dvh - 54px)', overflowY: 'auto',
          transition: 'padding-bottom .3s cubic-bezier(.22,1,.36,1)',
          animation: 'slideUp var(--dur-med) var(--ease-spring-out)',
        }}
      >
        <div aria-hidden style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--handle)', margin: '0 auto 12px' }} />
        {/* Title and ✕ on every tab: Revisados and "nothing to review" had no way to close. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {inDetail ? (
            <button
              type="button"
              onClick={() => setDetail(false)}
              style={{ flex: 1, textAlign: 'left', background: 'none', border: 'none', padding: '12px 0', color: 'var(--q10-text)', fontSize: 16, cursor: 'pointer' }}
            >
              ‹ {t('inbox.mailboxTitle')}
            </button>
          ) : (
            <h2 style={{ flex: 1, margin: 0, fontWeight: 700, fontSize: 18 }}>{t('inbox.mailboxTitle')}</h2>
          )}
          {inDetail && <NavPill review={review} />}
          <button
            type="button"
            onClick={review.close}
            aria-label={t('action.close')}
            className="hit"
            style={{
              width: 30, height: 30, borderRadius: 15, border: 'none', background: 'var(--surface-sunken)',
              color: 'var(--text-muted)', cursor: 'pointer', fontSize: 14,
            }}
          >
            ✕
          </button>
        </div>
        {tab === 1 ? (
          <>
            {tabs}
            <div role="tabpanel" id="inbox-panel-1" aria-labelledby="inbox-tab-1">
              <InboxReviewed onRestored={() => void review.reload()} />
            </div>
          </>
        ) : !d ? <>{tabs}<div role="tabpanel" id="inbox-panel-0" aria-labelledby="inbox-tab-0"><AllDone review={review} /></div></> : !inDetail ? (
          <>
            {tabs}
            <div role="tabpanel" id="inbox-panel-0" aria-labelledby="inbox-tab-0">
              <InboxList
                review={review}
                onOpen={(x) => { review.goTo(review.items.indexOf(x)); setDetail(true); }}
              />
            </div>
          </>
        ) : (
          <>
            <Segments review={review} />

            <InboxFields review={review} d={d} swipe={swipe} />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 8, marginTop: 14 }}>
              <button
                type="button"
                onClick={() => review.discard()}
                disabled={review.busy}
                style={{
                  height: 50, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none',
                  fontWeight: 600, fontSize: 15, cursor: 'pointer', color: 'var(--text-muted)',
                }}
              >
                {t('inbox.discard')}
              </button>
              <button
                type="button"
                onClick={() => review.accept()}
                disabled={!review.canAccept}
                style={{
                  height: 50, borderRadius: 14, border: 'none', fontWeight: 700, fontSize: 15,
                  cursor: review.canAccept ? 'pointer' : 'not-allowed',
                  background: review.canAccept ? 'var(--q10)' : 'var(--surface-sunken)',
                  color: review.canAccept ? 'var(--on-accent)' : 'var(--text-dim)',
                }}
              >
                {t(d.status === 'pending' ? 'inbox.schedule' : 'inbox.record')}
              </button>
            </div>
            <BetweenAccountsButton review={review} d={d} height={40} />
            {review.bulkCount >= 2 && (
              <button
                type="button"
                onClick={review.acceptAll}
                disabled={review.busy}
                style={{
                  width: '100%', marginTop: 6, height: 40, border: 'none', background: 'none',
                  color: 'var(--q10-text)', fontWeight: 600, fontSize: 14, cursor: 'pointer',
                }}
              >
                {fill(t('inbox.recordAllComplete'), { n: review.bulkCount })}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
