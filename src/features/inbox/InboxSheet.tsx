import { useEffect, useRef, useState } from 'react';
import { Chevron } from '@/components/ui/Chevron';
import { Sheet } from '@/components/ui/Sheet';
import { SheetHeader } from '@/components/ui/SheetHeader';
import { InboxReviewed, InboxTabs } from './InboxReviewed';
import { InboxList } from './InboxList';
import { InboxActions } from './BetweenAccounts';
import { RuleLink, RuleSheet, RulesSection } from './InboxRules';
import type { InboxRule } from '@/data/supabase/inboxRules';
import type { Draft } from './review';
import { useT } from '@/i18n/language';
import { AllDone, InboxFields, NavPill, useSwipe } from './InboxFields';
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
  // Reglas del Buzón: the sheet that makes or edits one, over this one.
  const [ruleSheet, setRuleSheet] = useState<{ d?: Draft; rule?: InboxRule } | null>(null);
  const rulesSection = <RulesSection review={review} onEdit={(r) => setRuleSheet({ rule: r })} />;
  const tabs = <InboxTabs tab={tab} pending={review.items.length} onTab={setTab} />;

  return (
    <Sheet
      label={t('inbox.navTitle')}
      onClose={review.close}
      // The undo toast sits at the top now (1.42.2): no room to make at the bottom.
      padding="10px 18px calc(var(--safe-bottom) + 30px)"
    >
        {/* Title and ✕ on every tab: Revisados and "nothing to review" had no way to close. */}
        <SheetHeader
          title={t('inbox.mailboxTitle')}
          onClose={review.close}
          lead={inDetail ? (
            <button
              type="button"
              onClick={() => setDetail(false)}
              style={{ textAlign: 'left', background: 'none', border: 'none', padding: '12px 0', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', cursor: 'pointer' }}
            >
              <Chevron dir="left" />{t('inbox.mailboxTitle')}
            </button>
          ) : undefined}
          trailing={inDetail ? <NavPill review={review} /> : undefined}
        />
        {tab === 1 ? (
          <>
            {tabs}
            <div role="tabpanel" id="inbox-panel-1" aria-labelledby="inbox-tab-1">
              <InboxReviewed onRestored={() => void review.reload()} />
            </div>
          </>
        ) : !d ? <>{tabs}<div role="tabpanel" id="inbox-panel-0" aria-labelledby="inbox-tab-0"><AllDone review={review} />{rulesSection}</div></> : !inDetail ? (
          <>
            {tabs}
            <div role="tabpanel" id="inbox-panel-0" aria-labelledby="inbox-tab-0">
              <InboxList
                review={review}
                onOpen={(x) => { review.goTo(review.items.indexOf(x)); setDetail(true); }}
                onRule={(x) => setRuleSheet({ d: x })}
              />
              {rulesSection}
            </div>
          </>
        ) : (
          <>
            <div style={{ height: 10 }} />
            <InboxFields review={review} d={d} swipe={swipe} />
            <InboxActions review={review} d={d} />
            <RuleLink review={review} d={d} onOpen={() => setRuleSheet({ d })} />
          </>
        )}
        {ruleSheet && <RuleSheet review={review} d={ruleSheet.d} rule={ruleSheet.rule} onClose={() => setRuleSheet(null)} />}
    </Sheet>
  );
}
