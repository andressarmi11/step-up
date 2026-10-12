import { monthName } from '@/components/ui/MonthNav';
import type { ChatContext } from '@/domain/savings/chat/context';
import type { CategoryPlan } from '@/domain/savings/types';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { money, short } from '../text';

type T = (k: TextKey) => string;

/**
 * "Dónde recortar"'s key fact (AHORRO-AI.md §2), in amber: the number that
 * backs the cut, from the user's own data. This month's deliveries or rides
 * when there are any, else the engine's reason. Null when no data backs it.
 */
export function keyFact(t: T, c: CategoryPlan, ctx: Pick<ChatContext, 'deliveries' | 'rides'> | null): string | null {
  const sum = (xs: ReadonlyArray<{ amount: number }>) => xs.reduce((a, x) => a + x.amount, 0);
  if (c.categoryId === 'cat-alimentacion' && ctx && ctx.deliveries.length > 1) {
    return fill(t('ai.factDeliveries'), { n: ctx.deliveries.length, amount: short(sum(ctx.deliveries)) });
  }
  if (c.categoryId === 'cat-transporte' && ctx && ctx.rides.length > 1) {
    return fill(t('ai.factRides'), { n: ctx.rides.length, amount: short(sum(ctx.rides)) });
  }
  const r = c.reason;
  if (!r) return null;
  switch (r.kind) {
    case 'deliveries':
      return fill(t('ai.factDeliveriesAvg'), { n: Math.max(1, r.perMonth), amount: short(r.amountPerMonth) });
    case 'rides':
      return fill(t('ai.factRidesAvg'), { n: Math.max(1, r.perMonth), amount: short(r.amountPerMonth) });
    case 'topSubscription':
      return r.count > 1
        ? fill(t('ai.factSubs'), { n: r.count, total: short(c.avg), top: r.concept, amount: short(r.amountPerMonth) })
        : fill(t('ai.factSubs1'), { top: r.concept, amount: short(r.amountPerMonth) });
    case 'aboveAverage':
      return fill(t('ai.factAbove'), { pct: r.pct, month: monthName(r.month).toLowerCase() });
    case 'oneOff':
      return fill(t('ai.factOneOff'), { concept: r.concept, amount: money(r.amount) });
    case 'topConcepts':
      return fill(t('ai.factTop'), { list: r.concepts.join(t('save.and')) });
    case 'thisMonth':
      return fill(t('ai.factThisMonth'), { spent: short(r.spent), avg: short(r.avg) });
  }
}
