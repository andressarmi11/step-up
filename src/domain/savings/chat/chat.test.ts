import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../seed/defaultCategories';
import type { Transaction } from '../../types';
import { buildChatContext, type ChatInput } from './context';
import { classify } from './intents';
import { categoryIn, parseAmount, parseTerm } from './parse';
import { capacityOf, planCards } from './planCards';

const TODAY = '2026-10-20';

describe('parseAmount', () => {
  it.each([
    ['Quiero ahorrar 3 millones', 3_000_000],
    ['ahorrar 3M en 6 meses', 3_000_000],
    ['mi meta: 2,5M', 2_500_000],
    ['3 palos para diciembre', 3_000_000],
    ['500 mil', 500_000],
    ['500k al mes', 500_000],
    ['$2.000.000', 2_000_000],
    ['save 3 million in a year', 3_000_000],
    ['$1,500,000 by june', 1_500_000],
    ['en 6 meses quiero 10M', 10_000_000],
  ])('%s → %d', (text, value) => {
    expect(parseAmount(text, TODAY)).toBe(value);
  });

  it('ignores small numbers that aren\'t money', () => {
    expect(parseAmount('máximo 2 noches por semana', TODAY)).toBeNull();
    expect(parseAmount('¿Cuánto me queda?', TODAY)).toBeNull();
  });
});

describe('parseTerm', () => {
  it.each([
    ['en 6 meses', 6],
    ['Mi meta: 10M en 1 año', 12],
    ['en dos años', 24],
    ['medio año', 6],
    ['in 18 months', 18],
    ['en 8 semanas', 2],
    ['lo quiero este mes', 1],
    ['No lo quiero en 20 meses si no este mes', 1],
    ['no en 2 años, en 6 meses', 6],
    ['antes de que acabe este año', 2],
  ])('%s → %d months', (text, months) => {
    expect(parseTerm(text, TODAY)?.months).toBe(months);
  });

  it('counts months up to a named month', () => {
    expect(parseTerm('para diciembre', TODAY)?.months).toBe(2);
    expect(parseTerm('by march', TODAY)?.months).toBe(5);
  });

  it('keeps "20" in "20 meses" away from the amount', () => {
    expect(parseAmount('No lo quiero en 20 meses si no este mes', TODAY)).toBeNull();
  });

  it('is null without a term', () => {
    expect(parseTerm('quiero ahorrar 3M', TODAY)).toBeNull();
  });
});

describe('categoryIn', () => {
  it('finds a category by its name or a common word, and the user\'s own ones', () => {
    const cats = [...DEFAULT_CATEGORIES, { ...DEFAULT_CATEGORIES[0]!, id: 'c-pets', name: 'Mascotas', isArchived: false }];
    expect(categoryIn('¿Por qué subió Salud?', cats)).toBe('cat-salud');
    expect(categoryIn('cuánto gasto en domicilios', cats)).toBe('cat-alimentacion');
    expect(categoryIn('why did Health go up', cats)).toBe('cat-salud');
    expect(categoryIn('y mascotas?', cats)).toBe('c-pets');
    expect(categoryIn('hola', cats)).toBeNull();
  });
});

describe('classify', () => {
  const c = (text: string) => classify(text, DEFAULT_CATEGORIES, TODAY);

  it('reads the suggested questions', () => {
    expect(c('¿Dónde puedo ahorrar más?').kind).toBe('whereSave');
    expect(c('Quiero ahorrar 3M en 6 meses')).toEqual({ kind: 'plan', goal: 3_000_000, months: 6 });
    expect(c('Mi meta: 10M en 1 año')).toEqual({ kind: 'plan', goal: 10_000_000, months: 12 });
    expect(c('¿Por qué subió Salud?')).toEqual({ kind: 'whyUp', categoryId: 'cat-salud' });
    expect(c('¿Y las suscripciones?').kind).toBe('subscriptions');
    expect(c('Dame un plan')).toEqual({ kind: 'plan', goal: null, months: null });
    expect(c('I want to save 3M in 6 months')).toEqual({ kind: 'plan', goal: 3_000_000, months: 6 });
  });

  it('answers the money questions', () => {
    expect(c('¿Cuánto me queda?').kind).toBe('left');
    expect(c('how much do I have left').kind).toBe('left');
    expect(c('¿En qué gasto más?').kind).toBe('biggest');
    expect(c('¿Qué me falta pagar?').kind).toBe('pending');
    expect(c('¿Cómo van mis presupuestos?').kind).toBe('budgets');
    expect(c('cuántos domicilios pedí').kind).toBe('deliveries');
    expect(c('¿cuánto gasto en Uber?').kind).toBe('rides');
    expect(c('¿Cómo recorto alimentación sin comer peor?')).toEqual({ kind: 'category', categoryId: 'cat-alimentacion' });
    expect(c('¿En qué entretenimiento puedo recortar sin aburrirme?')).toEqual({ kind: 'category', categoryId: 'cat-entretenimiento' });
    expect(c('¿Cómo viajo gastando menos?')).toEqual({ kind: 'category', categoryId: 'cat-viajes' });
    expect(c('cuéntame de entretenimiento')).toEqual({ kind: 'category', categoryId: 'cat-entretenimiento' });
    expect(c('hola').kind).toBe('greeting');
    expect(c('gracias!').kind).toBe('thanks');
  });

  it('turns down anything that isn\'t the user\'s finances, investments included', () => {
    expect(c('¿Qué clima hace hoy en Bogotá?').kind).toBe('offTopic');
    expect(c('cuéntame un chiste').kind).toBe('offTopic');
    expect(c('escribe un poema sobre el mar').kind).toBe('offTopic');
    expect(c('who won the world cup').kind).toBe('offTopic');
    expect(c('¿En qué acciones debería invertir?').kind).toBe('investments');
    expect(c('should I buy bitcoin').kind).toBe('investments');
    expect(c('').kind).toBe('offTopic');
  });
});

let seq = 0;
function tx(o: Partial<Transaction>): Transaction {
  return {
    id: `t${++seq}`, type: 'expense', concept: 'x', amount: 0, date: '2026-10-12', categoryId: null,
    paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '', ...o,
  };
}

/** Jul–Sep 2026 history plus October so far (paid monthly, on the 1st). */
function input(): ChatInput {
  const txs: Transaction[] = [];
  for (const m of ['07', '08', '09']) {
    txs.push(
      tx({ type: 'income', concept: 'Salario', amount: 8_000_000, date: `2026-${m}-01` }),
      tx({ categoryId: 'cat-hogar', concept: 'Arriendo', amount: 2_500_000, date: `2026-${m}-02` }),
      tx({ categoryId: 'cat-alimentacion', concept: 'Mercado', amount: 600_000, date: `2026-${m}-03` }),
      ...[5, 9, 13, 17].map((d) => tx({ categoryId: 'cat-alimentacion', concept: 'Rappi', amount: 60_000, date: `2026-${m}-${d}` })),
      ...[4, 8, 12].map((d) => tx({ categoryId: 'cat-transporte', concept: 'Uber', amount: 25_000, date: `2026-${m}-${String(d).padStart(2, '0')}` })),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Cine', amount: 150_000, date: `2026-${m}-10` }),
      tx({ categoryId: 'cat-compras', concept: 'Ropa', amount: 300_000, date: `2026-${m}-12` }),
      tx({ categoryId: 'cat-salud', concept: 'Farmacia', amount: 100_000, date: `2026-${m}-15` }),
    );
  }
  txs.push(
    tx({ type: 'income', concept: 'Salario', amount: 8_000_000, date: '2026-10-01' }),
    tx({ categoryId: 'cat-hogar', concept: 'Arriendo', amount: 2_500_000, date: '2026-10-02' }),
    tx({ categoryId: 'cat-alimentacion', concept: 'Rappi', amount: 70_000, date: '2026-10-05' }),
    tx({ categoryId: 'cat-alimentacion', concept: 'Rappi', amount: 50_000, date: '2026-10-08' }),
    tx({ categoryId: 'cat-servicios', concept: 'Luz', amount: 200_000, date: '2026-10-25', status: 'pending' }),
    tx({ categoryId: 'cat-salud', concept: 'Cirugía', amount: 900_000, date: '2026-10-11' }),
  );
  return {
    today: TODAY, transactions: txs, analyticsTransactions: txs, categories: DEFAULT_CATEGORIES, recurringRules: [],
    budgets: [], currency: 'COP', payDays: [1], locked: ['cat-salud'],
  };
}

describe('buildChatContext', () => {
  it('has Inicio\'s numbers for the month: received, paid, pending and what\'s left', () => {
    const ctx = buildChatContext(input());
    expect(ctx.received).toBe(8_000_000);
    expect(ctx.paid).toBe(2_500_000 + 70_000 + 50_000 + 900_000);
    expect(ctx.toPay).toBe(200_000);
    expect(ctx.left).toBe(8_000_000 - 2_500_000 - 70_000 - 50_000 - 900_000 - 200_000);
    expect(ctx.pending.map((t) => t.concept)).toEqual(['Luz']);
    expect(ctx.expenses[0]!.concept).toBe('Arriendo');
    expect(ctx.deliveries).toHaveLength(2);
  });
});

describe('planCards', () => {
  const ctx = buildChatContext(input());

  it('never puts fixed or "No tocar" categories in a card', () => {
    for (const card of planCards(ctx.plans, null, null)) {
      const ids = card.top.map((c) => c.categoryId);
      expect(ids).not.toContain('cat-hogar');
      expect(ids).not.toContain('cat-salud');
      expect(card.top.length).toBeLessThanOrEqual(3);
    }
  });

  it('grows with the intensity and recommends Equilibrado without a goal', () => {
    const [gentle, balanced, intense] = planCards(ctx.plans, null, null);
    expect(gentle!.total).toBeLessThanOrEqual(balanced!.total);
    expect(balanced!.total).toBeLessThanOrEqual(intense!.total);
    expect(balanced!.recommended).toBe(true);
    expect(gentle!.verdict).toEqual({ kind: 'noGoal' });
  });

  it('says whether a goal with a term is reached, and recommends the gentlest that reaches it', () => {
    const gentleTotal = capacityOf(ctx.plans.gentle);
    const easy = planCards(ctx.plans, gentleTotal * 6, 6);
    expect(easy[0]!.verdict.kind).toBe('reaches');
    expect(easy[0]!.recommended).toBe(true);

    const hard = planCards(ctx.plans, capacityOf(ctx.plans.intense) * 12 + 1_000_000, 12);
    expect(hard.every((c) => c.verdict.kind === 'short')).toBe(true);
    expect(hard.find((c) => c.recommended)!.intensity).toBe('intense');
    const v = hard[2]!.verdict;
    expect(v.kind === 'short' && v.realisticMonths).toBeGreaterThan(12);
  });

  it('gives the months to a goal without a term', () => {
    const cards = planCards(ctx.plans, 3_000_000, null);
    expect(cards[1]!.verdict).toEqual({ kind: 'goalMonths', months: Math.ceil(3_000_000 / capacityOf(ctx.plans.balanced)) });
  });
});
