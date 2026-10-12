import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '@/domain/seed/defaultCategories';
import { buildChatContext } from '@/domain/savings/chat/context';
import { classify } from '@/domain/savings/chat/intents';
import type { Transaction } from '@/domain/types';
import { TEXTS, type TextKey } from '@/i18n/texts';
import { reply, tipsOf, questionOf } from './answers';

const t = (k: TextKey) => TEXTS.es[k];
const TODAY = '2026-10-20';
let seq = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++seq}`, type: 'expense', concept: 'x', amount: 0, date: '2026-10-12', categoryId: null,
  paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '', ...o,
});

function ctx(extra: Transaction[] = []) {
  const txs: Transaction[] = [];
  for (const m of ['07', '08', '09']) {
    txs.push(
      tx({ type: 'income', concept: 'Salario', amount: 6_000_000, date: `2026-${m}-01` }),
      tx({ categoryId: 'cat-hogar', concept: 'Arriendo', amount: 2_000_000, date: `2026-${m}-02` }),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Cine', amount: 200_000, date: `2026-${m}-10` }),
      tx({ categoryId: 'cat-compras', concept: 'Ropa', amount: 300_000, date: `2026-${m}-12` }),
      ...[5, 9, 13].map((d) => tx({ categoryId: 'cat-alimentacion', concept: 'Rappi', amount: 50_000, date: `2026-${m}-${String(d).padStart(2, '0')}` })),
    );
  }
  txs.push(
    tx({ type: 'income', concept: 'Salario', amount: 6_000_000, date: '2026-10-01' }),
    tx({ categoryId: 'cat-hogar', concept: 'Arriendo', amount: 2_000_000, date: '2026-10-02' }),
    tx({ categoryId: 'cat-servicios', concept: 'Internet', amount: 120_000, date: '2026-10-28', status: 'pending' }),
    ...extra,
  );
  return buildChatContext({
    today: TODAY, transactions: txs, analyticsTransactions: txs, categories: DEFAULT_CATEGORIES, recurringRules: [],
    budgets: [], currency: 'COP', payDays: [1], locked: [],
  });
}

const deps = { t, language: 'es' as const, catName: (id: string) => DEFAULT_CATEGORIES.find((c) => c.id === id)?.name ?? id, displayName: 'Andres' };
const ask = (text: string, c = ctx()) => reply(classify(text, DEFAULT_CATEGORIES, TODAY), c, deps);

describe('Step up AI replies', () => {
  it('"¿Cuánto me queda?" gives the month\'s real totals', () => {
    const r = ask('¿Cuánto me queda?');
    expect(r.text).toContain('recibiste $\u00a06.000.000');
    expect(r.text).toContain('ya pagaste $\u00a02.000.000');
    expect(r.text).toContain('te faltan $\u00a0120.000');
    expect(r.text).toContain('Te queda $\u00a03.880.000');
    expect(r.cards).toBeUndefined();
  });

  it('a goal with a term brings the three cards and a verdict', () => {
    const r = ask('Quiero ahorrar 3M en 6 meses');
    expect(r.cards).toEqual({ goal: 3_000_000, months: 6 });
    expect(r.text).toMatch(/necesitas \$\u00a0500\.000 al mes/);
  });

  it('turns down other topics kindly and never shows an error', () => {
    expect(ask('¿Qué clima hace hoy?').text).toBe(TEXTS.es['ai.offTopic']);
    expect(ask('¿Debería invertir en acciones?').text).toBe(TEXTS.es['ai.investments']);
  });

  it('where to save never names a fixed category as a cut', () => {
    const r = ask('¿Dónde puedo ahorrar más?');
    expect(r.text).toMatch(/recortar .*Entretenimiento/);
    expect(r.text).toMatch(/No toco Hogar/);
    expect(r.cards).toEqual({ goal: null, months: null });
  });

  it('without a month of history, says so instead of making up a plan', () => {
    const c = buildChatContext({
      today: TODAY, transactions: [], analyticsTransactions: [], categories: DEFAULT_CATEGORIES, recurringRules: [],
      budgets: [], currency: 'COP', payDays: [1], locked: [],
    });
    const r = ask('Dame un plan', c);
    expect(r.text).toBe(TEXTS.es['ai.notEnough']);
    expect(r.cards).toBeUndefined();
  });

  it('every reply stays short (about 80 words)', () => {
    const c = ctx([tx({ categoryId: 'cat-suscripciones', concept: 'Netflix', amount: 45_000, date: '2026-10-07' })]);
    for (const q of ['¿Dónde puedo ahorrar más?', 'Mi meta: 10M en 1 año', '¿Por qué subió Salud?', '¿Y las suscripciones?', 'Dame un plan', '¿En qué gasto más?', 'resumen']) {
      expect(ask(q, c).text.split(/\s+/).length, q).toBeLessThanOrEqual(85);
    }
  });

  it('has three tips and a question for every category, and generic ones for the user\'s own', () => {
    for (const id of ['cat-alimentacion', 'cat-transporte', 'cat-suscripciones', 'cat-salud', 'cat-mascotas']) {
      expect(tipsOf(t, id)).toHaveLength(3);
      expect(tipsOf(t, id).every(Boolean)).toBe(true);
    }
    expect(questionOf(t, 'cat-alimentacion', 'Alimentación')).toBe('¿Cómo recorto alimentación sin comer peor?');
    expect(questionOf(t, 'cat-mascotas', 'Mascotas')).toBe('¿Cómo recorto mascotas?');
  });
});
