/**
 * Step up AI's replies (AHORRO-AI.md): rules and templates over the
 * user's own data, in their language, about 80 words at most. The
 * figures come from the context (Inicio's numbers and the savings engine);
 * the templates only say them.
 */
import { monthName } from '@/components/ui/MonthNav';
import type { ChatContext } from '@/domain/savings/chat/context';
import type { Intent } from '@/domain/savings/chat/intents';
import { planCards } from '@/domain/savings/chat/planCards';
import type { CategoryPlan } from '@/domain/savings/types';
import type { SavingsIntensity, Transaction } from '@/domain/types';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { money, reasonText, short } from '../text';

type T = (k: TextKey) => string;

export interface ReplyDeps {
  t: T;
  language: 'es' | 'en';
  catName: (id: string) => string;
  displayName: string;
}

export interface Reply {
  text: string;
  /** Show the three plan cards under the reply. */
  cards?: { goal: number | null; months: number | null };
}

const SEED_TIPS = ['alimentacion', 'entretenimiento', 'compras', 'transporte', 'suscripciones', 'salud', 'viajes'] as const;

/** The tips' key for a category: its seeded name, or the generic set. */
export function tipsKey(categoryId: string): string {
  const k = categoryId.replace(/^cat-/, '');
  return (SEED_TIPS as readonly string[]).includes(k) ? k : 'other';
}

export function tipsOf(t: T, categoryId: string): string[] {
  const k = tipsKey(categoryId);
  return [1, 2, 3].map((n) => t(`ai.tip.${k}.${n}` as TextKey));
}

/** The question the "Preguntar a la AI" button sends for a category. */
export function questionOf(t: T, categoryId: string, name: string): string {
  return fill(t(`ai.ask.${tipsKey(categoryId)}` as TextKey), { name: name.toLowerCase() });
}

export function intensityName(t: T, i: SavingsIntensity): string {
  return t(i === 'gentle' ? 'save.gentle' : i === 'balanced' ? 'save.balanced' : 'save.intense');
}

export function monthsText(t: T, n: number): string {
  return n === 1 ? t('ai.month1') : fill(t('ai.months'), { n });
}

function monthOf(ctx: ChatContext, language: 'es' | 'en'): string {
  const name = monthName(ctx.month.m);
  return language === 'es' ? name.toLowerCase() : name;
}

function joinList(t: T, items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')}${t('save.and')}${items[items.length - 1]}`;
}

function sum(txs: readonly Transaction[]): number {
  return txs.reduce((a, t) => a + t.amount, 0);
}

/** This month's spending by category, biggest first. */
function byCategory(ctx: ChatContext): Array<{ id: string; total: number }> {
  const m = new Map<string, number>();
  for (const t of ctx.expenses) if (t.categoryId) m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + t.amount);
  return [...m.entries()].map(([id, total]) => ({ id, total })).sort((a, b) => b.total - a.total);
}

/** The biggest concepts of a category this month. */
function topConcepts(ctx: ChatContext, categoryId: string, n = 2): string[] {
  const m = new Map<string, number>();
  for (const t of ctx.expenses) if (t.categoryId === categoryId) m.set(t.concept, (m.get(t.concept) ?? 0) + t.amount);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([c]) => c);
}

function balancedCut(ctx: ChatContext, categoryId: string): CategoryPlan | undefined {
  return ctx.plans.balanced.categories.find((c) => c.categoryId === categoryId);
}

/** The reply to one message. Never empty, never a technical error. */
export function reply(intent: Intent, ctx: ChatContext, d: ReplyDeps): Reply {
  const { t, language, catName } = d;
  const month = monthOf(ctx, language);
  const balanced = ctx.plans.balanced;

  switch (intent.kind) {
    case 'greeting':
      return { text: fill(t('ai.hello'), { name: d.displayName ? `, ${d.displayName}` : '' }) };
    case 'thanks':
      return { text: t('ai.thanks') };
    case 'offTopic':
      return { text: t('ai.offTopic') };
    case 'investments':
      return { text: t('ai.investments') };

    case 'left': {
      let text = fill(t('ai.left'), { month, received: money(ctx.received), paid: money(ctx.paid), toPay: money(ctx.toPay), left: money(ctx.left) });
      if (ctx.toReceive > 0) text += fill(t('ai.leftToReceive'), { amount: money(ctx.toReceive) });
      return { text };
    }

    case 'biggest': {
      if (ctx.expenses.length === 0) return { text: fill(t('ai.noExpenses'), { month }) };
      const list = ctx.expenses.slice(0, 3).map((x) => `${x.concept} (${short(x.amount)})`);
      const cats = byCategory(ctx).slice(0, 2).map((c) => `${catName(c.id)} (${short(c.total)})`);
      return { text: fill(t('ai.biggest'), { month, list: joinList(t, list) }) + (cats.length ? fill(t('ai.biggestCats'), { list: joinList(t, cats) }) : '') };
    }

    case 'pending': {
      if (ctx.pending.length === 0) return { text: fill(t('ai.noPending'), { month }) };
      const list = ctx.pending.slice(0, 3).map((x) => `${x.concept} (${short(x.amount)})`);
      const key = ctx.pending.length === 1 ? 'ai.pending1' : 'ai.pending';
      return { text: fill(t(key), { n: ctx.pending.length, amount: money(sum(ctx.pending)), month, list: joinList(t, list) }) };
    }

    case 'budgets': {
      if (ctx.budgets.length === 0) return { text: fill(t('ai.noBudgets'), { month }) };
      const list = ctx.budgets.slice(0, 4).map((b) => fill(t('ai.budgetLine'), { name: catName(b.categoryId), spent: short(b.spent), limit: short(b.limit) }));
      const over = ctx.budgets.filter((b) => b.kind === 'limit' && b.spent > b.limit).map((b) => catName(b.categoryId));
      return { text: fill(t('ai.budgets'), { month, list: joinList(t, list) }) + (over.length ? fill(t('ai.budgetsOver'), { list: joinList(t, over) }) : t('ai.budgetsOk')) };
    }

    case 'whyUp': {
      const name = catName(intent.categoryId);
      const c = balancedCut(ctx, intent.categoryId);
      if (!c) return { text: fill(t('ai.noHistoryCat'), { name }) };
      const spent = sum(ctx.expenses.filter((x) => x.categoryId === intent.categoryId));
      const tops = topConcepts(ctx, intent.categoryId);
      if (c.avg > 0 && spent >= 1.15 * c.avg) {
        const text = fill(t('ai.upThisMonth'), { name, spent: money(spent), pct: Math.round((spent / c.avg - 1) * 100), avg: money(c.avg) });
        return { text: text + (tops.length ? fill(t('ai.upTop'), { list: joinList(t, tops) }) : '') };
      }
      if (c.reason?.kind === 'aboveAverage') {
        return { text: fill(t('ai.upLastMonth'), { name, pct: c.reason.pct, month: monthName(c.reason.month).toLowerCase(), avg: money(c.avg) }) };
      }
      if (c.reason?.kind === 'oneOff') {
        return { text: fill(t('ai.upOneOff'), { name, concept: c.reason.concept, amount: money(c.reason.amount), avg: money(c.avg) }) };
      }
      return { text: fill(t('ai.notUp'), { name, spent: money(spent), avg: money(c.avg) }) };
    }

    case 'category': {
      const name = catName(intent.categoryId);
      const c = balancedCut(ctx, intent.categoryId);
      if (!c) return { text: fill(t('ai.noHistoryCat'), { name }) };
      const spent = sum(ctx.expenses.filter((x) => x.categoryId === intent.categoryId));
      let text = fill(t('ai.catAvg'), { name, avg: money(c.avg) });
      if (spent > 0) text += fill(t('ai.catThisMonth'), { spent: money(spent) });
      if (c.fixed) text += t('ai.catFixed');
      else if (c.locked) text += t('ai.catLocked');
      else if (c.cut > 0 && c.reason) text += fill(t('ai.catCut'), { cut: money(c.cut), why: reasonText(t, c.reason) });
      else text += t('ai.catNoCut');
      if (!c.fixed && !c.locked && c.cut > 0) text += ` ${tipsOf(t, intent.categoryId)[0]}`;
      return { text };
    }

    case 'subscriptions': {
      const c = balancedCut(ctx, 'cat-suscripciones');
      const subs = ctx.expenses.filter((x) => x.categoryId === 'cat-suscripciones');
      if (subs.length) {
        const by = new Map<string, number>();
        for (const s of subs) by.set(s.concept, (by.get(s.concept) ?? 0) + s.amount);
        const sorted = [...by.entries()].sort((a, b) => b[1] - a[1]);
        const [top, topAmount] = sorted[0]!;
        if (sorted.length === 1) return { text: fill(t('ai.subs1'), { top, topAmount: money(topAmount) }) };
        return { text: fill(t('ai.subs'), { n: sorted.length, amount: money(sum(subs)), top, topAmount: money(topAmount) }) };
      }
      if (c?.reason?.kind === 'topSubscription') {
        const r = c.reason;
        if (r.count === 1) return { text: fill(t('ai.subs1'), { top: r.concept, topAmount: money(r.amountPerMonth) }) };
        return { text: fill(t('ai.subs'), { n: r.count, amount: money(c.avg), top: r.concept, topAmount: money(r.amountPerMonth) }) };
      }
      return { text: t('ai.noSubs') };
    }

    case 'deliveries': {
      if (ctx.deliveries.length === 0) return { text: fill(t('ai.noDeliveries'), { month }) };
      const n = ctx.deliveries.length;
      let text = fill(t(n === 1 ? 'ai.deliveries1' : 'ai.deliveries'), { n, month, amount: money(sum(ctx.deliveries)) });
      const c = balancedCut(ctx, 'cat-alimentacion');
      if (c && c.cut > 0) text += fill(t('ai.deliveriesCut'), { cut: money(c.cut) });
      return { text };
    }

    case 'rides': {
      if (ctx.rides.length === 0) return { text: fill(t('ai.noRides'), { month }) };
      const n = ctx.rides.length;
      return { text: fill(t(n === 1 ? 'ai.rides1' : 'ai.rides'), { n, month, amount: money(sum(ctx.rides)) }) };
    }

    case 'whereSave': {
      if (!balanced.enoughHistory) return { text: t('ai.notEnough') };
      const cuts = balanced.categories.filter((c) => c.cut > 0).sort((a, b) => b.cut - a.cut);
      if (cuts.length === 0) return { text: t('ai.nothingToCut') };
      const list = cuts.slice(0, 4).map((c) => `${catName(c.categoryId)} (${short(c.cut)})`);
      const keep = balanced.categories.filter((c) => c.fixed || c.locked).map((c) => catName(c.categoryId));
      const text = fill(t('ai.whereSave'), { list: joinList(t, list) })
        + (keep.length ? fill(t('ai.whereSaveKeep'), { list: joinList(t, keep) }) : '')
        + fill(t('ai.whereSaveTotal'), { total: money(balanced.total) });
      return { text, cards: { goal: null, months: null } };
    }

    case 'plan': {
      if (!balanced.enoughHistory) return { text: t('ai.notEnough') };
      if (ctx.plans.intense.total <= 0) return { text: t('ai.nothingToCut') };
      const { goal, months } = intent;
      const cards = planCards(ctx.plans, goal, months);
      const rec = cards.find((c) => c.recommended)!;
      let text: string;
      if (goal && months) {
        const need = Math.ceil(goal / months);
        if (rec.total >= need) {
          text = fill(t('ai.planReaches'), { need: money(need), intensity: intensityName(t, rec.intensity), total: money(rec.total) });
        } else {
          const max = ctx.plans.intense.total;
          const realistic = Math.ceil(goal / max);
          const unit = 100_000;
          const alt = Math.floor((max * months) / unit) * unit;
          text = fill(t('ai.planShort'), {
            goal: money(goal), months: monthsText(t, months), need: money(need), max: money(max),
            realistic: monthsText(t, realistic), alt: money(alt),
          });
        }
      } else if (goal) {
        const total = balanced.total;
        text = total > 0
          ? fill(t('ai.planGoal'), { total: money(total), goal: money(goal), months: monthsText(t, Math.ceil(goal / total)) })
          : t('ai.nothingToCut');
      } else {
        text = fill(t('ai.planNoGoal'), { total: money(balanced.total) });
      }
      return { text, cards: { goal, months } };
    }

    case 'summary': {
      let text = fill(t('ai.summary'), { month, left: money(ctx.left) });
      const top = byCategory(ctx)[0];
      if (top) text += fill(t('ai.summaryTop'), { name: catName(top.id) });
      if (balanced.enoughHistory && balanced.total > 0) text += fill(t('ai.summaryPlan'), { total: money(balanced.total) });
      return { text };
    }
  }
}
