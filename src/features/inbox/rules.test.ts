import { describe, expect, it } from 'vitest';
import { interpretText } from '@/domain/nlp/interpret';
import { ruleFor, ruleMerchant } from '@/domain/nlp/merchant';
import type { InboxEntry } from '@/data/supabase/inbox';
import type { InboxRule } from '@/data/supabase/inboxRules';
import type { Category, PaymentMethod, Transaction } from '@/domain/types';
import { applyRule, autoCap, autoRecordable, buildDraft, flagDuplicates, ruleSuggestion } from './review';
import { autoRuleFor, pushText } from './pushText';

const TODAY = '2026-12-14';
const ctx = { today: TODAY, mainCurrency: 'COP', knownCurrencies: ['COP', 'USD'] };
const entry = (text: string, ruleId: string | null = null, origen = 'sms'): InboxEntry => ({ id: 'e1', text, origen, createdAt: '2026-12-14T17:00:00Z', ruleId });
const read = (e: InboxEntry) => buildDraft(e, interpretText(e.text, TODAY, {
  conceptIndex: [], categoryIds: ['cat-dom', 'cat-food'], methodRows: [], defaultMethodId: null,
}), {}, ctx);
const RAPPI_SMS = 'Bancolombia: Compraste $32.900 en RAPPI*COLOMBIA con tu T.Cred *4321, el 14/12/2026 a las 12:31.';
const cat = (id: string, extra: Partial<Category> = {}): Category => ({ id, name: id, icon: 'other', color: 'blue', kind: 'expense', isArchived: false, sortOrder: 0, updatedAt: '', ...extra });
const visa = { id: 'm-visa', type: 'credit', name: 'Visa', isDefault: false, cutoffDay: 20, paymentDay: 5 } as PaymentMethod;
const rule = (extra: Partial<InboxRule> = {}): InboxRule => ({ id: 'r1', merchant: 'rappi', categoryId: 'cat-dom', paymentMethodId: 'm-visa', auto: true, hits: 0, ...extra });
const rctx = { categories: [cat('cat-dom'), cat('cat-food')], methods: [visa] };
const tx = (concept: string, amount: number, categoryId = 'cat-dom'): Transaction => ({
  id: concept + amount, type: 'expense', concept, amount, date: '2026-12-01', categoryId, paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '',
} as Transaction);

describe('ruleFor', () => {
  const rules = [{ merchant: 'rappi' }, { merchant: 'ara' }, { merchant: 'exito poblado' }, { merchant: 'exito' }];
  it('matches from the start of a word, never inside one', () => {
    expect(ruleFor('RAPPI*COLOMBIA', rules)?.merchant).toBe('rappi');
    expect(ruleFor('Pago Rappi', rules)?.merchant).toBe('rappi');
    expect(ruleFor('PARADA 5', rules)).toBeNull();
    expect(ruleFor('ARA 123', rules)?.merchant).toBe('ara');
  });
  it('the longest word wins', () => {
    expect(ruleFor('EXITO POBLADO', rules)?.merchant).toBe('exito poblado');
    expect(ruleFor('EXITO LAURELES', rules)?.merchant).toBe('exito');
  });
  it('never for a generic name', () => {
    expect(ruleFor('Transferencia', [{ merchant: 'transferencia' }])).toBeNull();
    expect(ruleFor('Pago QR', [{ merchant: 'pago qr' }])).toBeNull();
  });
  it('a new rule takes the normalized merchant', () => {
    expect(ruleMerchant('RAPPI*COLOMBIA')).toBe('rappi colombia');
    expect(ruleMerchant('Éxito  Poblado')).toBe('exito poblado');
  });
});

describe('applyRule', () => {
  it('fills the category and method and says so', () => {
    const d = applyRule(read(entry(RAPPI_SMS)), rule(), {}, rctx);
    expect(d).toMatchObject({ categoryId: 'cat-dom', paymentMethodId: 'm-visa', hint: 'rule', ruleBroken: false });
  });
  it('what the person picked wins', () => {
    const d = applyRule(read(entry(RAPPI_SMS)), rule(), { categoryId: 'cat-food' }, rctx);
    expect(d.categoryId).toBe('cat-food');
  });
  it('a deleted or archived category marks the rule broken (mesa A5)', () => {
    expect(applyRule(read(entry(RAPPI_SMS)), rule(), {}, { ...rctx, categories: [cat('cat-dom', { isArchived: true })] }).ruleBroken).toBe(true);
    expect(applyRule(read(entry(RAPPI_SMS)), rule(), {}, { ...rctx, methods: [] }).ruleBroken).toBe(true);
  });
  it('only expenses (Root, 2026-12-15)', () => {
    const d = read(entry('Nequi: Recibiste $120.000 de RAPPI.'));
    expect(applyRule(d, rule(), {}, rctx)).toBe(d);
  });
});

describe('autoRecordable', () => {
  const ok = (e: InboxEntry, extra: Partial<InboxRule> = {}, cap: number | null = 100_000) =>
    autoRecordable(applyRule(read(e), rule(extra), {}, rctx), { mainCurrency: 'COP', today: TODAY, cap });
  it('a bank SMS ingest marked with that rule, complete and under the ceiling', () => {
    expect(ok(entry(RAPPI_SMS, 'r1'))).toBe(true);
  });
  it('not without the mark of ingest, or with another rule\'s (mesa C2)', () => {
    expect(ok(entry(RAPPI_SMS))).toBe(false);
    expect(ok(entry(RAPPI_SMS, 'r2'))).toBe(false);
  });
  it('not when the rule is not "sin preguntar"', () => {
    expect(ok(entry(RAPPI_SMS, 'r1'), { auto: false })).toBe(false);
  });
  it('not from a dictation or a Shortcut (mesa C1)', () => {
    expect(ok(entry(RAPPI_SMS, 'r1', 'dictado'))).toBe(false);
  });
  it('not over the ceiling, nor without history', () => {
    expect(ok(entry(RAPPI_SMS, 'r1'), {}, 30_000)).toBe(false);
    expect(ok(entry(RAPPI_SMS, 'r1'), {}, null)).toBe(false);
  });
  it('not when it looks like something already recorded (A-4)', () => {
    const d = applyRule(read(entry(RAPPI_SMS, 'r1')), rule(), {}, rctx);
    const flagged = flagDuplicates([d], [{ ...tx('Rappi', 32_900), date: TODAY }], 'COP')[0]!;
    expect(autoRecordable(flagged, { mainCurrency: 'COP', today: TODAY, cap: 100_000 })).toBe(false);
  });
  it('not when dated ahead (mesa A4)', () => {
    const e = entry('Bancolombia: Se programó un débito automático de $44.900 a RAPPI PRIME para el 20/12/2026.', 'r1');
    expect(ok(e)).toBe(false);
  });
});

describe('autoCap and ruleSuggestion', () => {
  it('3 times the largest from that merchant; null with no history', () => {
    expect(autoCap('rappi', [tx('RAPPI*COLOMBIA', 20_000), tx('Rappi', 45_000), tx('Uber', 900_000)])).toBe(135_000);
    expect(autoCap('rappi', [tx('Uber', 900_000)])).toBeNull();
  });
  it('offers a rule from 3 with one category', () => {
    const three = [tx('Rappi', 1), tx('Rappi', 2), tx('Rappi', 3), tx('Rappi', 4, 'cat-food')];
    expect(ruleSuggestion('RAPPI', three)).toEqual({ n: 3, categoryId: 'cat-dom' });
    expect(ruleSuggestion('RAPPI', three.slice(1))).toBeNull();
    expect(ruleSuggestion('Transferencia', three)).toBeNull();
  });
});

describe('ingest side (pushText bundle)', () => {
  it('autoRuleFor finds the rule of an expense SMS only', () => {
    expect(autoRuleFor(RAPPI_SMS, TODAY, [{ id: 'r1', merchant: 'rappi' }])).toBe('r1');
    expect(autoRuleFor(RAPPI_SMS, TODAY, [{ id: 'r1', merchant: 'uber' }])).toBeNull();
    expect(autoRuleFor('Nequi: Recibiste $120.000 de RAPPI.', TODAY, [{ id: 'r1', merchant: 'rappi' }])).toBeNull();
    expect(autoRuleFor('Bancolombia: Compraste en RAPPI', TODAY, [{ id: 'r1', merchant: 'rappi' }])).toBeNull();
  });
  it('the notification says the rule records it', () => {
    const p = pushText(RAPPI_SMS, { today: TODAY, language: 'es', currency: 'COP', pending: 3, auto: true });
    expect(p.body).toContain('Se anota sin preguntar con tu regla.');
    expect(pushText(RAPPI_SMS, { today: TODAY, language: 'es', currency: 'COP', pending: 3 }).body).toContain('3 por revisar');
  });
});
