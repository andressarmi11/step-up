/**
 * Step up AI's replies (AHORRO-AI.md): rules and templates over the
 * user's own data, in their language, about 80 words at most. The
 * figures come from the context (Inicio's numbers and the savings engine);
 * the templates only say them.
 */
import { monthName } from '@/components/ui/MonthNav';
import { plansFor, type ChatContext } from '@/domain/savings/chat/context';
import type { Intent } from '@/domain/savings/chat/intents';
import { capacityOf, planCards } from '@/domain/savings/chat/planCards';
import type { CategoryPlan, PlanResult } from '@/domain/savings/types';
import { SAVINGS_CATEGORY_ID, type SavingsIntensity, type Transaction } from '@/domain/types';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';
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
  cards?: { goal: number | null; months: number | null; exclude?: string[]; perMonth?: true };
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

/** Months are capitalised in both languages (Índigo §0). */
function monthOf(ctx: ChatContext): string {
  return monthName(ctx.month.m);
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

/** "Este mes vas alto en Entretenimiento (404K, promedio 94K) y Transporte (65K, promedio 18K). " — or nothing. */
function hotLead(t: T, catName: (id: string) => string, p: PlanResult): string {
  if (!p.hot.length) return '';
  const list = p.hot.slice(0, 2).map((h) => fill(t('ai.hotItem'), { name: catName(h.categoryId), spent: short(h.spent), avg: short(h.avg) }));
  return fill(t('ai.hotLead'), { list: joinList(t, list) });
}

/**
 * A goal for this very month. It comes out of what's free in the period
 * running now, the same money as "Puedes gastar hoy", and then what the
 * month's later periods free once their pay arrives (A-8): never out of
 * pay that hasn't come or what others owe you.
 */
function thisMonthGoal(goal: number, ctx: ChatContext, plans: Record<SavingsIntensity, PlanResult>, d: ReplyDeps): Reply {
  const { t, catName } = d;
  const b = plans.balanced;
  const now = Math.max(0, ctx.free);
  const later = ctx.laterFrom ? Math.max(0, ctx.later) : 0;
  const left = now + later;
  const hot = b.hot.slice(0, 2).map((h) => catName(h.categoryId));
  const when = ctx.laterFrom ? shortDay(ctx.laterFrom) : '';
  if (goal <= now) {
    const rest = now - goal;
    const days = Math.max(1, ctx.daysNow);
    const perDay = Math.floor(rest / days);
    // The usual day-to-day (non-fixed) spending, per day.
    const usual = Math.round((b.dailyTotal + b.total) / 30);
    let text = fill(t('ai.thisMonthYes'), { left: money(now), goal: money(goal), rest: money(rest), days, perDay: money(perDay) });
    if (later > 0) text += fill(t('ai.thisMonthLaterToo'), { date: when, later: money(later) });
    if (usual > 0) text += fill(t(usual > perDay ? 'ai.thisMonthTight' : 'ai.thisMonthEasy'), { usual: money(usual) });
    if (hot.length) text += fill(t('ai.thisMonthHot'), { list: joinList(t, hot) });
    return { text };
  }
  if (goal <= left) {
    let text = fill(t('ai.thisMonthLater'), { now: money(now), date: when, later: money(later), goal: money(goal) });
    if (hot.length) text += fill(t('ai.thisMonthHot'), { list: joinList(t, hot) });
    return { text };
  }
  const monthly = capacityOf(b);
  if (monthly <= 0) return { text: fill(t('ai.thisMonthNoPlan'), { left: money(left), goal: money(goal) }) };
  const months = 1 + Math.ceil((goal - left) / monthly);
  return {
    text: fill(t('ai.thisMonthNo'), { left: money(left), goal: money(goal), monthly: money(monthly), months: monthsText(t, months) }),
    cards: { goal, months: null },
  };
}

/** The reply to one message. Never empty, never a technical error. */
/** Mis ahorros as Inicio shows it, by pocket, plus Saldo a favor. */
function savingsText(ctx: ChatContext, d: ReplyDeps): string {
  const { t } = d;
  const sv = ctx.savings;
  let text = fill(t('ai.savingsTotal'), { total: money(sv.total) });
  if (sv.month !== 0) {
    text += fill(t(sv.monthPlanned !== 0 ? 'ai.savingsMonthPlanned' : 'ai.savingsMonth'), {
      amount: `${sv.month >= 0 ? '+' : '−'} ${money(Math.abs(sv.month))}`, month: monthOf(ctx),
    });
  }
  if (sv.pockets.length > 1 || (sv.pockets.length === 1 && sv.pockets[0]!.balance !== sv.total)) {
    const list = sv.pockets.map((p) => (p.goal
      ? fill(t('ai.savingsPocketGoal'), { name: p.name, amount: money(p.balance), goal: money(p.goal) })
      : `${p.name} ${money(p.balance)}`));
    text += fill(t('ai.savingsPockets'), { list: joinList(t, list) });
  }
  if (sv.carry > 0) text += fill(t('ai.savingsCarry'), { amount: money(sv.carry) });
  return text;
}

export function reply(intent: Intent, ctx: ChatContext, d: ReplyDeps): Reply {
  const { t, catName } = d;
  const month = monthOf(ctx);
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
        return { text: fill(t('ai.upLastMonth'), { name, pct: c.reason.pct, month: monthName(c.reason.month), avg: money(c.avg) }) };
      }
      if (c.reason?.kind === 'oneOff') {
        return { text: fill(t('ai.upOneOff'), { name, concept: c.reason.concept, amount: money(c.reason.amount), avg: money(c.avg) }) };
      }
      return { text: fill(t('ai.notUp'), { name, spent: money(spent), avg: money(c.avg) }) };
    }

    case 'savings':
      return { text: savingsText(ctx, d) };

    case 'category': {
      // The Ahorro category is Mis ahorros, not a cost to cut.
      if (intent.categoryId === SAVINGS_CATEGORY_ID) return { text: savingsText(ctx, d) };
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
      const lead = hotLead(t, catName, balanced);
      if (cuts.length === 0 && balanced.setAside <= 0) return { text: lead + t('ai.nothingToCut') };
      const keep = balanced.categories.filter((c) => c.fixed || c.locked).map((c) => catName(c.categoryId));
      let text = lead;
      if (cuts.length) {
        const list = cuts.slice(0, 4).map((c) => `${catName(c.categoryId)} (${short(c.cut)})`);
        text += fill(t('ai.whereSave'), { list: joinList(t, list) })
          + (keep.length ? fill(t('ai.whereSaveKeep'), { list: joinList(t, keep) }) : '')
          + fill(t('ai.whereSaveTotal'), { total: money(balanced.total) });
      }
      if (balanced.setAside > 0) text += fill(t(cuts.length ? 'ai.asideToo' : 'ai.asideOnly'), { aside: money(balanced.setAside) });
      return { text: text.trim(), cards: { goal: null, months: null } };
    }

    case 'plan': {
      const exclude = intent.exclude ?? [];
      const plans = plansFor(ctx, exclude);
      const b = plans.balanced;
      if (!b.enoughHistory) return { text: t('ai.notEnough') };
      const { goal, months } = intent;
      const perMonth = !!intent.perMonth;
      const without = exclude.length ? fill(t('ai.planWithout'), { list: joinList(t, exclude.map(catName)) }) : '';
      if (goal && months === 1 && !perMonth) {
        const r = thisMonthGoal(goal, ctx, plans, d);
        return r.cards ? { ...r, cards: { ...r.cards, ...(exclude.length ? { exclude } : {}) } } : r;
      }
      if (capacityOf(plans.intense) <= 0) return { text: t('ai.nothingToCut') };
      const cards = planCards(plans, goal, months, perMonth);
      const rec = cards.find((c) => c.recommended)!;
      const how = (c: typeof rec) => c.setAside > 0
        ? fill(t(c.cuts > 0 ? 'ai.planHow' : 'ai.planHowAside'), { intensity: intensityName(t, c.intensity), cuts: money(c.cuts), aside: money(c.setAside) })
        : fill(t('ai.planHowCuts'), { intensity: intensityName(t, c.intensity), cuts: money(c.cuts) });
      // Putting aside part of what's left over already covers it: say so, cuts are extra.
      const enough = (need: number) => rec.setAside >= need
        ? fill(t('ai.planAsideEnough'), { intensity: intensityName(t, rec.intensity), aside: money(rec.setAside) })
        : how(rec);
      let text: string;
      if (goal && perMonth) {
        // "500 mil al mes" (and "por 6 meses"): an amount every month, not a total.
        if (rec.total >= goal) {
          text = fill(t('ai.planMonthlyReaches'), { need: money(goal) }) + enough(goal)
            + (months ? fill(t('ai.planMonthlyTotal'), { months: monthsText(t, months), total: money(goal * months) }) : '');
        } else {
          text = fill(t('ai.planMonthlyShort'), { need: money(goal), max: money(capacityOf(plans.intense)) });
        }
      } else if (goal === null && months) {
        // Only a term: what each plan adds up to by then.
        text = fill(t('ai.planInMonths'), { months: monthsText(t, months), total: money(rec.total * months), monthly: money(rec.total) }) + how(rec)
          + t('ai.planInMonthsAsk');
      } else if (goal && months) {
        const need = Math.ceil(goal / months);
        if (rec.total >= need) {
          text = fill(t('ai.planReaches'), { need: money(need) }) + enough(need);
        } else {
          const max = capacityOf(plans.intense);
          const unit = 100_000;
          text = fill(t('ai.planShort'), {
            goal: money(goal), months: monthsText(t, months), need: money(need), max: money(max),
            realistic: monthsText(t, Math.ceil(goal / max)), alt: money(Math.floor((max * months) / unit) * unit),
          });
        }
      } else if (goal) {
        text = fill(t('ai.planGoal'), { total: money(rec.total), goal: money(goal), months: monthsText(t, Math.ceil(goal / rec.total)) }) + how(rec);
      } else {
        text = fill(t('ai.planNoGoal'), { total: money(rec.total) }) + how(rec);
      }
      const cardsMeta = { goal, months, ...(exclude.length ? { exclude } : {}), ...(perMonth ? { perMonth: true as const } : {}) };
      return { text: hotLead(t, catName, b) + text + without, cards: cardsMeta };
    }

    case 'summary': {
      let text = fill(t('ai.summary'), { month, left: money(ctx.left) });
      if (balanced.hot.length) text += ` ${hotLead(t, catName, balanced).trim()}`;
      const top = byCategory(ctx)[0];
      if (top) text += fill(t('ai.summaryTop'), { name: catName(top.id) });
      if (balanced.enoughHistory && capacityOf(balanced) > 0) text += fill(t('ai.summaryPlan'), { total: money(capacityOf(balanced)) });
      return { text };
    }
  }
}
