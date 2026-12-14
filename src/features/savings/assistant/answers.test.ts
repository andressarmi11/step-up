import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '@/domain/seed/defaultCategories';
import { buildChatContext, plansFor } from '@/domain/savings/chat/context';
import { planCards } from '@/domain/savings/chat/planCards';
import { classify, type PlanMemory } from '@/domain/savings/chat/intents';
import type { Transaction } from '@/domain/types';
import { TEXTS, type TextKey } from '@/i18n/texts';
import { reply, tipsOf, questionOf } from './answers';
import { snapshotOf } from '@/domain/savings/chat/llm';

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
const ask = (text: string, c = ctx(), prev: PlanMemory | null = null) => reply(classify(text, DEFAULT_CATEGORIES, TODAY, prev), c, deps);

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

  it('a goal for this month comes out of what is left this month', () => {
    // Te queda: 6.000.000 − 2.000.000 − 120.000 = 3.880.000; 12 days to the end of October.
    const r = ask('Quiero ahorrar 200 mil este mes');
    expect(r.text).toMatch(/^Sí alcanza este mes/);
    expect(r.text).toContain('te quedan $\u00a03.680.000 para 12 días');
    expect(r.cards).toBeUndefined();
    const no = ask('Quiero ahorrar 5M este mes');
    expect(no.text).toMatch(/^Este mes no alcanza/);
    expect(no.cards).toEqual({ goal: 5_000_000, months: null });
  });

  it('a goal for this month counts only money that already arrived, like Puedes gastar hoy (A-8)', () => {
    const history: Transaction[] = [];
    for (const m of ['07', '08', '09', '10']) {
      history.push(
        tx({ type: 'income', concept: 'Salario', amount: 2_000_000, date: `2026-${m}-10` }),
        tx({ type: 'income', concept: 'Salario', amount: 2_000_000, date: `2026-${m}-25` }),
        tx({ categoryId: 'cat-hogar', concept: 'Arriendo', amount: 1_500_000, date: `2026-${m}-11` }),
        tx({ categoryId: 'cat-alimentacion', concept: 'Rappi', amount: 300_000, date: `2026-${m}-15` }),
      );
    }
    const now = [
      tx({ type: 'income', concept: 'Salario', amount: 2_000_000, date: '2026-11-10' }),
      tx({ categoryId: 'cat-hogar', concept: 'Arriendo', amount: 1_700_000, date: '2026-11-11' }),
      // What a friend owes you in Compartidas isn't money you have (F-4).
      tx({ type: 'income', concept: 'Me debe Ana', amount: 100_000, date: '2026-11-11', status: 'pending', sharedKind: 'share' }),
      tx({ type: 'income', concept: 'Salario', amount: 2_000_000, date: '2026-11-25', status: 'pending' }),
      tx({ categoryId: 'cat-hogar', concept: 'Fijos', amount: 1_200_000, date: '2026-11-26', status: 'pending' }),
    ];
    const all = [...history, ...now];
    const c = buildChatContext({
      today: '2026-11-12', transactions: all, analyticsTransactions: all, categories: DEFAULT_CATEGORIES, recurringRules: [],
      budgets: [], currency: 'COP', payDays: [10, 25], locked: [],
    });
    expect(c.free).toBe(300_000);
    expect(c.later).toBe(800_000);
    expect(c.laterFrom).toBe('2026-11-25');
    const r = ask('Quiero ahorrar 500 mil este mes', c);
    expect(r.text).toMatch(/^Alcanza, pero no hoy/);
    expect(r.text).toContain('hoy tienes $\u00a0300.000 libres');
    expect(r.text).toContain('entran $\u00a0800.000 libres más');
    const small = ask('Quiero ahorrar 100 mil este mes', c);
    expect(small.text).toContain('te quedan $\u00a0200.000 para 13 días');
  });

  it('"no en 20 meses, este mes" changes the term of the last plan instead of being off-topic', () => {
    const r = ask('No lo quiero en 20 meses si no este mes', ctx(), { goal: 200_000, months: null });
    expect(r.text).toMatch(/^Sí alcanza este mes/);
    const longer = ask('¿y en 3 meses?', ctx(), { goal: 3_000_000, months: 6 });
    expect(longer.cards).toEqual({ goal: 3_000_000, months: 3 });
    const amount = ask('mejor 1M', ctx(), { goal: 3_000_000, months: 6 });
    expect(amount.cards).toEqual({ goal: 1_000_000, months: 6 });
  });

  it('only a term: what each plan adds up to by then', () => {
    for (const q of ['Lo quiero en 3 meses', '¿Cuánto puedo ahorrar en 6 meses?', 'quiero ahorrar por 6 meses']) {
      const r = ask(q);
      expect(r.text, q).toMatch(/^En \d+ meses puedes juntar \$/);
      expect(r.cards?.goal, q).toBeNull();
    }
  });

  it('an amount a month is not a total: "500 mil al mes", for a while too', () => {
    const r = ask('Quiero ahorrar 500 mil al mes');
    expect(r.cards).toEqual({ goal: 500_000, months: null, perMonth: true });
    expect(r.text).toMatch(/^Sí se puede ahorrar \$\u00a0500\.000 al mes|^Con tus datos, \$\u00a0500\.000 al mes no alcanza/);
    const long = ask('ahorrar 300 mil mensuales por 6 meses');
    expect(long.cards).toEqual({ goal: 300_000, months: 6, perMonth: true });
    expect(long.text).toContain('En 6 meses juntas $\u00a01.800.000');
    expect(ask('Quiero ahorrar 50M al mes').text).toMatch(/no alcanza: lo máximo realista es/);
    // A follow-up keeps it monthly.
    expect(ask('mejor 200 mil', ctx(), { goal: 500_000, months: null, perMonth: true }).cards).toEqual({ goal: 200_000, months: null, perMonth: true });
  });

  it('"sin tocar comida" redoes the plan without it, and the cards remember it', () => {
    const r = ask('Sin tocar comida', ctx(), { goal: 3_000_000, months: 6 });
    expect(r.cards).toEqual({ goal: 3_000_000, months: 6, exclude: ['cat-alimentacion'] });
    expect(r.text).toContain('No toqué Alimentación');
    const cards = planCards(plansFor(ctx(), r.cards!.exclude), 3_000_000, 6);
    for (const c of cards) expect(c.top.map((x) => x.categoryId)).not.toContain('cat-alimentacion');
  });

  it('a question right after a plan is still that question', () => {
    expect(ask('¿Cuánto me queda este mes?', ctx(), { goal: 3_000_000, months: 6 }).text).toMatch(/Te queda/);
  });

  it('what runs hot this month comes first', () => {
    const c = ctx([tx({ categoryId: 'cat-entretenimiento', concept: 'Discoteca', amount: 600_000, date: '2026-10-12' })]);
    expect(ask('¿Dónde puedo ahorrar más?', c).text).toMatch(/^Este mes vas alto en Entretenimiento \(\$\s600\sK, tu promedio es \$\s200\sK\)/);
    expect(ask('Dame un plan', c).text).toMatch(/^Este mes vas alto en Entretenimiento/);
  });

  it('a plan counts what can be put aside from what is left over', () => {
    const r = ask('Dame un plan');
    expect(r.text).toMatch(/apartas \$\u00a0[\d.]+ de lo que te sobra/);
  });
});

describe('Step up AI: Mis ahorros (capturas de Root, 2026-11-04)', () => {
  const base = () => {
    const txs: Transaction[] = [
      tx({ type: 'income', concept: 'Salario', amount: 6_000_000, date: '2026-10-01' }),
      tx({ categoryId: 'cat-ahorro', concept: 'Ahorro', amount: 100_000, date: '2026-09-15' }),
      tx({ categoryId: 'cat-ahorro', concept: 'Ahorro', amount: 75_094, date: '2026-10-05' }),
      tx({ categoryId: 'cat-ahorro', concept: 'Ahorro', amount: 100_000, date: '2026-10-25', status: 'pending' }),
    ];
    return buildChatContext({
      today: TODAY, transactions: txs, analyticsTransactions: txs, categories: DEFAULT_CATEGORIES, recurringRules: [],
      budgets: [], currency: 'COP', payDays: [1], locked: [], savingsOpening: 54_097_844,
      pockets: [{ name: 'Viaje', balance: 2_000_000, goal: 5_000_000 }, { name: 'Sin asignar', balance: 52_272_938 }],
    });
  };

  it.each([
    'El ahorro total que tengo en los bolsillos, el de todos',
    'El ahorro total no el de este mes, ese es el que debes usar',
    '¿Cuánto tengo en mis ahorros?',
    'mis bolsillos',
  ])('"%s" answers the total, not this month', (q) => {
    expect(classify(q, DEFAULT_CATEGORIES, TODAY).kind).toBe('savings');
    const r = ask(q, base());
    expect(r.text).toContain('$\u00a054.372.938');
    expect(r.text).toContain('Viaje $\u00a02.000.000 de $\u00a05.000.000');
    expect(r.text).not.toContain('gasto fijo');
  });

  it('the model\'s summary carries Mis ahorros apart from this month', () => {
    const snap = snapshotOf(base(), { currency: 'COP', catName: (id) => id, monthName: (m) => String(m) });
    expect(snap).toContain('MIS AHORROS');
    expect(snap).toContain('54.372.938');
    expect(snap).toMatch(/Ahorro de este mes .*: 175\.094/);
    expect(snap).toContain('Viaje 2.000.000 (meta 5.000.000)');
  });

  it('a plan with an amount is still a plan', () => {
    expect(classify('Quiero ahorrar 3M en 6 meses', DEFAULT_CATEGORIES, TODAY).kind).toBe('plan');
  });

  it('the Ahorro category answers Mis ahorros, never "no lo recorto"', () => {
    const r = reply({ kind: 'category', categoryId: 'cat-ahorro' }, base(), deps);
    expect(r.text).toContain('$\u00a054.372.938');
  });
});
