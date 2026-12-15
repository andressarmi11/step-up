import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { interpretText } from '@/domain/nlp/interpret';
import type { InboxEntry } from '@/data/supabase/inbox';
import { LanguageProvider } from '@/i18n/language';
import { InboxSheet } from './InboxSheet';
import { ago, arrivalDay, bankFromText, bulkable, buildDraft, flagDuplicates, isWithdrawal, moveIndex, payFromPocket, queueTone, toCashMove, receivedCopy, scheduledCopyOf, sourceOf, toTransaction, transferTwin, type Draft, type Edits } from './review';
import type { Transaction } from '@/domain/types';
import { keepScheduledPeriod, resolveChargePeriod } from '@/domain/period/resolve';
import type { InboxReview } from './useInboxReview';

const TODAY = '2026-09-30';
const ctx = { today: TODAY, mainCurrency: 'COP', knownCurrencies: ['COP', 'USD'] };
const entry = (id: string, text: string, origen = 'sms'): InboxEntry => ({ id, text, origen, createdAt: '2026-09-30T12:00:00Z' });
const draft = (e: InboxEntry, edits: Edits = {}) => buildDraft(e, interpretText(e.text, TODAY, {
  conceptIndex: [], categoryIds: ['cat-alimentacion', 'cat-transporte'], methodRows: [], defaultMethodId: null,
}), edits, ctx);

const LUNCH = entry('a', 'Bancolombia: Compraste $500.000,00 en RESTAURANTE EL CIELO con tu T.Deb *4521');
const NO_AMOUNT = entry('d', 'Bancolombia: Compra aprobada en UBER.');
const FUTURE = entry('c', 'Bancolombia: Se programó un débito automático de $44.900 a NETFLIX.COM para el 05/10/2026.');
const INCOME = entry('b', 'Nequi: Recibiste $120.000 de JUAN PEREZ.', 'atajo');

describe('buildDraft', () => {
  it('a whole message is complete, paid today, and green', () => {
    const d = draft(LUNCH);
    expect(d).toMatchObject({ amount: 500_000, complete: true, status: 'paid', hint: 'ok', source: 'sms', bank: 'Bancolombia' });
  });

  it('without an amount it is red and incomplete', () => {
    const d = draft(NO_AMOUNT);
    expect(d).toMatchObject({ amount: null, missing: 'amount', complete: false, hint: 'missing' });
  });

  it('typing the missing amount completes it, and the hint says the user wrote it', () => {
    const d = draft(NO_AMOUNT, { amount: 18_000 });
    expect(d).toMatchObject({ amount: 18_000, missing: null, complete: true, hint: 'typed', originallyMissing: 'amount' });
  });

  it('dated ahead: scheduled (pending) and blue', () => {
    expect(draft(FUTURE)).toMatchObject({ date: '2026-10-05', status: 'pending', hint: 'future' });
  });

  it('the user can move it to today: then it happened', () => {
    expect(draft(FUTURE, { date: TODAY })).toMatchObject({ status: 'paid', hint: 'ok' });
  });

  it('an emptied concept turns it red', () => {
    expect(draft(LUNCH, { concept: '  ' })).toMatchObject({ missing: 'concept', complete: false });
  });

  it('keeps the space being typed and trims it only when saved', () => {
    const d = draft(LUNCH, { concept: 'Transferencia ' });
    expect(d.concept).toBe('Transferencia ');
    const tx = toTransaction(d, { id: 'x', now: '2026-09-30T12:00:00Z', methods: [], mainCurrency: 'COP', fxRate: null });
    expect(tx?.concept).toBe('Transferencia');
  });
});

describe('bulkable — "Anotar los N completos"', () => {
  it('never takes one that came in incomplete, even after it was typed', () => {
    const drafts = [draft(LUNCH), draft(INCOME), draft(NO_AMOUNT, { amount: 18_000 }), draft(NO_AMOUNT)];
    expect(bulkable(drafts, 'COP').map((d) => d.entry.id)).toEqual(['a', 'b']);
  });

  it('leaves foreign-currency ones for one-by-one review', () => {
    expect(bulkable([draft(LUNCH, { currency: 'USD' }), draft(INCOME)], 'COP').map((d) => d.entry.id)).toEqual(['b']);
  });
});

describe('toTransaction', () => {
  const base = { id: 't1', now: '2026-09-30T12:00:00Z', methods: [], mainCurrency: 'COP', fxRate: 1 };

  it('uses the edited values and keeps the trace', () => {
    const tx = toTransaction(draft(NO_AMOUNT, { amount: 18_000, categoryId: 'cat-transporte' }), base)!;
    expect(tx).toMatchObject({ amount: 18_000, categoryId: 'cat-transporte', status: 'paid', source: 'sms', sourceLabel: 'Bancolombia' });
  });

  it('refuses an incomplete one', () => {
    expect(toTransaction(draft(NO_AMOUNT), base)).toBeNull();
  });

  it('converts a foreign amount and keeps the original', () => {
    const tx = toTransaction(draft(LUNCH, { currency: 'USD', amount: 20 }), { ...base, fxRate: 4000 })!;
    expect(tx).toMatchObject({ amount: 80_000, currency: 'USD', originalAmount: 20, fxRate: 4000 });
  });
});

describe('moving without deciding (BANDEJA-WEB.md)', () => {
  it('move never leaves the range', () => {
    expect(moveIndex(0, -1, 4)).toBe(0);
    expect(moveIndex(3, 1, 4)).toBe(3);
    expect(moveIndex(1, 1, 4)).toBe(2);
    expect(moveIndex(5, 0, 4)).toBe(3);
    expect(moveIndex(0, 1, 0)).toBe(0);
  });

  it('edits are kept by id: moving away and back finds what was typed', () => {
    // The hook keeps { [entryId]: Edits }; a draft rebuilt from them after a
    // move is the same one the user left.
    const edits: Record<string, Edits> = { d: { amount: 18_000 } };
    const before = draft(NO_AMOUNT, edits.d);
    draft(LUNCH, edits.a ?? {}); // moved to another one
    const after = draft(NO_AMOUNT, edits.d);
    expect(after).toEqual(before);
    expect(after.amount).toBe(18_000);
  });

  it('colours each one in the queue', () => {
    expect(queueTone(draft(NO_AMOUNT))).toBe('missing');
    expect(queueTone(draft(FUTURE))).toBe('future');
    expect(queueTone(draft(LUNCH))).toBe('ok');
  });
});

describe('small helpers', () => {
  it('reads the source and the bank', () => {
    expect(sourceOf('dictado')).toBe('dictation');
    expect(sourceOf('lo-que-sea')).toBe('atajo');
    expect(bankFromText('Nequi: Recibiste')).toBe('Nequi');
    expect(bankFromText('gasté 20 mil')).toBeNull();
  });

  it('says how long ago', () => {
    const now = Date.parse('2026-09-30T13:00:00Z');
    expect(ago('2026-09-30T12:59:40Z', now)).toEqual({ n: 0, unit: 'now' });
    expect(ago('2026-09-30T12:54:00Z', now)).toEqual({ n: 6, unit: 'min' });
    expect(ago('2026-09-30T11:00:00Z', now)).toEqual({ n: 2, unit: 'h' });
  });
});

describe('InboxSheet', () => {
  beforeAll(() => { vi.stubGlobal('navigator', { language: 'es-CO' }); });

  function fakeReview(current: Draft, items: Draft[] = [current], bulkCount = 0, fundingPockets: InboxReview['fundingPockets'] = []): InboxReview {
    const noop = () => {};
    return {
      enabled: true, loaded: true, open: true, openOnEntry: false, items, idx: Math.max(0, items.indexOf(current)), current,
      doneCount: 0, recorded: 0, discarded: 0, bulkCount, busy: false, canAccept: current.complete,
      fx: { status: 'same' }, toast: null, fresh: new Set(), mainCurrency: 'COP', quickCurrencies: undefined,
      payDays: [10, 25], categories: [], methods: [], today: TODAY,
      openAt: noop, close: noop, move: noop, goTo: noop, patch: noop, accept: noop, canAcceptItem: () => false, discard: noop, acceptAll: noop, twinOf: () => null, betweenAccounts: noop, withdrawal: () => false, toCash: noop, fundingPockets,
      reload: async () => {}, undo: async () => {},
      rules: [], createRule: async (r) => ({ ...r, id: 'r1', hits: 0 }), deleteRule: async () => {}, suggestion: () => null,
    };
  }
  function render(edits: Edits = {}, e = NO_AMOUNT, bulkCount = 0, total = 4, pockets: InboxReview['fundingPockets'] = []): string {
    const current = draft(e, edits);
    const items = [current, ...[LUNCH, INCOME, FUTURE].slice(0, total - 1).map((x) => draft(x))];
    return renderToStaticMarkup(createElement(LanguageProvider, null, createElement(InboxSheet, {
      review: fakeReview(current, items, bulkCount, pockets),
      initialView: 'detail',
    })));
  }
  const acceptButton = (html: string) => html.match(/<button[^>]*>Anotar<\/button>/)?.[0] ?? '';

  it('a missing amount turns "Anotar" off, and typing it turns it on', () => {
    expect(acceptButton(render())).toContain('disabled');
    expect(render()).toContain('El mensaje llegó sin el monto');
    expect(render()).not.toContain('No pude leer el monto');
    expect(acceptButton(render({ amount: 18_000 }))).not.toContain('disabled');
    expect(render({ amount: 18_000 })).toContain('Monto escrito por ti');
  });

  it('"Sale de un bolsillo" only with pockets that have money, and says what comes out', () => {
    const pockets = [{ id: 'p1', name: 'Coomeva', color: 'red', balance: 300_000 }];
    expect(render({}, LUNCH)).not.toContain('Sale de un bolsillo');
    expect(render({}, LUNCH, 0, 4, pockets)).toContain('Sale de un bolsillo');
    expect(render({}, INCOME, 0, 4, pockets)).not.toContain('Sale de un bolsillo');
    const html = render({ fromPocket: 'p1' }, LUNCH, 0, 4, pockets);
    expect(html).toContain('300.000 de Coomeva. No baja lo que te queda');
  });

  it('a future one says "Programar" and why it does not count today', () => {
    const html = render({}, FUTURE);
    expect(html).toContain('Programar');
    expect(html).toContain('Se agenda como pendiente y no cuenta hoy');
  });

  it('one by one never offers "Anotar los N"', () => {
    // One by one it is never offered (design review 2026-11-10): the list decides that.
    expect(render({}, LUNCH, 3)).not.toContain('que están completos');
  });

  it('shows the position and the source line', () => {
    const html = render({}, LUNCH);
    expect(html).toContain('1 de 4');
    expect(html).toMatch(/SMS · Bancolombia · /);
  });

  it('Buzón (Esencial A) opens on the list: one row each, and "Anotar los N" with two or more complete', () => {
    const current = draft(LUNCH);
    const items = [current, draft(INCOME), draft(NO_AMOUNT)];
    const html = renderToStaticMarkup(createElement(LanguageProvider, null, createElement(InboxSheet, {
      review: fakeReview(current, items, 2),
    })));
    expect(html.match(/data-testid="inbox-row"/g)).toHaveLength(3);
    expect(html).toContain('Anotar los 2 que están completos');
    expect(html).toContain('Completar');
    expect(html).not.toContain('El mensaje llegó sin el monto');
  });
});

describe('arrivalDay (audit C1: read an entry against the day it arrived)', () => {
  it('is the local day of created_at, never after today', () => {
    const created = new Date(2026, 9, 24, 21, 30).toISOString();
    expect(arrivalDay(created, '2026-10-26')).toBe('2026-10-24');
    expect(arrivalDay(created, '2026-10-20')).toBe('2026-10-20');
    expect(arrivalDay('not a date', '2026-10-26')).toBe('2026-10-26');
  });
});

describe('the salary SMS is its repeat\'s pending copy (audit N1)', () => {
  const base = { concept: 'Salario', categoryId: null, paymentMethodId: null, quincenaKey: null, createdAt: 'c', updatedAt: 'u' };
  const copy: Transaction = { ...base, id: 'rule-1:2026-10-25', type: 'income', amount: 3_000_000, date: '2026-10-25', status: 'pending', recurringRuleId: 'rule-1', periodKey: '2026-10-25' };
  const sms: Transaction = { ...base, id: 'new', type: 'income', amount: 2_980_000, date: '2026-10-23', status: 'paid', source: 'sms', updatedAt: 'now' };

  it('finds the copy two days ahead with a close amount', () => {
    expect(scheduledCopyOf(sms, [copy], 'COP')?.id).toBe(copy.id);
  });

  it('not an expense, a paid copy, a far date or a different amount', () => {
    expect(scheduledCopyOf({ ...sms, type: 'expense' }, [copy], 'COP')).toBeNull();
    expect(scheduledCopyOf(sms, [{ ...copy, status: 'paid' }], 'COP')).toBeNull();
    expect(scheduledCopyOf(sms, [{ ...copy, date: '2026-10-30' }], 'COP')).toBeNull();
    expect(scheduledCopyOf({ ...sms, amount: 2_000_000 }, [copy], 'COP')).toBeNull();
    expect(scheduledCopyOf(sms, [{ ...copy, recurringRuleId: undefined }], 'COP')).toBeNull();
  });

  it('a bonus of the same amount four days before the pay stays apart (audit A-5)', () => {
    expect(scheduledCopyOf({ ...sms, date: '2026-10-21' }, [copy], 'COP')).toBeNull();
    expect(scheduledCopyOf({ ...sms, date: '2026-10-27' }, [copy], 'COP')?.id).toBe(copy.id);
  });

  it('marked received, it keeps counting in the period of the 25th', () => {
    const payDays = [10, 25];
    const saved = keepScheduledPeriod(copy, receivedCopy(copy, sms), payDays);
    expect(saved).toMatchObject({ id: copy.id, status: 'paid', date: '2026-10-23', amount: 2_980_000, source: 'sms' });
    expect(resolveChargePeriod(saved, payDays)).toBe(resolveChargePeriod(copy, payDays));
  });
});

describe('transferTwin (A-3)', () => {
  const SENT = entry('s', 'Bancolombia: Enviaste $1.000.000 a NEQUI desde tu cuenta *4521.');
  const GOT = entry('r', 'Nequi: Recibiste $1.000.000 de BANCOLOMBIA.');

  it('the send and the receipt of the same amount are two halves of one move', () => {
    const all = [draft(SENT), draft(GOT), draft(LUNCH)];
    expect(transferTwin(all[0]!, all, 'COP')?.entry.id).toBe('r');
    expect(transferTwin(all[1]!, all, 'COP')?.entry.id).toBe('s');
  });

  it('not a different amount, nor two of the same type', () => {
    const other = draft(INCOME);
    expect(transferTwin(draft(SENT), [draft(SENT), other], 'COP')).toBeNull();
    expect(transferTwin(draft(LUNCH), [draft(LUNCH), draft(SENT)], 'COP')).toBeNull();
  });
});

describe('a repeating expense by SMS is its pending copy (A-1)', () => {
  const base = { categoryId: 'cat-suscripciones', paymentMethodId: null, quincenaKey: null, createdAt: 'c', updatedAt: 'u' };
  const copy: Transaction = { ...base, id: 'rule-n:2026-11-05', concept: 'Netflix', type: 'expense', amount: 45_900, date: '2026-11-05', status: 'pending', recurringRuleId: 'rule-n', periodKey: '2026-11-05' };
  const sms: Transaction = { ...base, id: 'new', concept: 'NETFLIX.COM', categoryId: null, type: 'expense', amount: 45_900, date: '2026-11-05', status: 'paid', source: 'sms', updatedAt: 'now' };

  it('joins it by name, by category or as a nameless transfer', () => {
    expect(scheduledCopyOf(sms, [copy], 'COP')?.id).toBe(copy.id);
    expect(scheduledCopyOf({ ...sms, concept: 'Pago', categoryId: 'cat-suscripciones' }, [copy], 'COP')?.id).toBe(copy.id);
    expect(scheduledCopyOf({ ...sms, concept: 'Transferencia' }, [copy], 'COP')?.id).toBe(copy.id);
  });

  it('not another merchant with the same amount, nor a copy already joined', () => {
    expect(scheduledCopyOf({ ...sms, concept: 'Almuerzo Crepes' }, [copy], 'COP')).toBeNull();
    expect(scheduledCopyOf(sms, [{ ...copy, source: 'sms' }], 'COP')).toBeNull();
  });

  it('a debit charge leaves it paid; a card charge keeps it owed on the new cycle (A-2)', () => {
    expect(receivedCopy(copy, sms)).toMatchObject({ id: copy.id, status: 'paid', source: 'sms' });
    const card = { ...sms, status: 'pending' as const, paymentMethodId: 'nu', cycleCutoffDate: '2026-11-25', cyclePaymentDate: '2026-12-10' };
    expect(receivedCopy(copy, card)).toMatchObject({ id: copy.id, status: 'pending', paymentMethodId: 'nu', cyclePaymentDate: '2026-12-10' });
  });
});

describe('card purchases from the inbox stay owed (A-2)', () => {
  it('a happened purchase on a credit card is pending until the statement', () => {
    const visa = { id: 'v', type: 'credit' as const, name: 'Visa', isDefault: false, cutoffDay: 15, paymentDay: 2, updatedAt: '' };
    const d = { ...draft(LUNCH), paymentMethodId: 'v' };
    const tx = toTransaction(d, { id: 'x', now: 'n', methods: [visa], mainCurrency: 'COP', fxRate: 1 })!;
    expect(tx).toMatchObject({ status: 'pending', cyclePaymentDate: '2026-11-02' });
    expect(toTransaction(draft(LUNCH), { id: 'y', now: 'n', methods: [], mainCurrency: 'COP', fxRate: 1 })?.status).toBe('paid');
  });
});

describe('the same money twice is flagged (A-4)', () => {
  const recorded: Transaction = {
    id: 'r', type: 'expense', concept: 'Almuerzo', amount: 500_000, date: '2026-09-29', categoryId: null,
    paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '',
  };

  it('against something already recorded: amber, out of the bulk', () => {
    const [d] = flagDuplicates([draft(LUNCH)], [recorded], 'COP');
    expect(d).toMatchObject({ hint: 'duplicate', duplicateOf: { concept: 'Almuerzo', amount: 500_000, date: '2026-09-29' } });
    expect(bulkable([d!], 'COP')).toHaveLength(0);
  });

  it('the later of two arrivals with the same amount and day', () => {
    const twin = entry('z', 'Compra por $500.000 en RESTAURANTE EL CIELO');
    const later = { ...twin, createdAt: '2026-09-30T12:05:00Z' };
    const flagged = flagDuplicates([draft(later), draft(LUNCH)], [], 'COP');
    expect(flagged[0]!.duplicateOf).toBeTruthy();
    expect(flagged[1]!.duplicateOf).toBeFalsy();
  });

  it('not a different amount, a far day, or a pending repeat copy (joined instead)', () => {
    expect(flagDuplicates([draft(LUNCH)], [{ ...recorded, amount: 450_000 }], 'COP')[0]!.duplicateOf).toBeFalsy();
    expect(flagDuplicates([draft(LUNCH)], [{ ...recorded, date: '2026-09-27' }], 'COP')[0]!.duplicateOf).toBeFalsy();
    expect(flagDuplicates([draft(LUNCH)], [{ ...recorded, status: 'pending', recurringRuleId: 'r1' }], 'COP')[0]!.duplicateOf).toBeFalsy();
  });
});

describe('retiro a efectivo', () => {
  const ATM = entry('w', 'Bancolombia: Retiraste $200.000 en ATM PARQUE LLERAS de tu cuenta *4521.');
  it('a retiro del cajero is suggested as cash, a purchase is not', () => {
    expect(isWithdrawal(draft(ATM), [])).toBe(true);
    expect(isWithdrawal(draft(LUNCH), [])).toBe(false);
    expect(isWithdrawal(draft(INCOME), [])).toBe(false);
  });

  it('a retiro at a corresponsal too, and a corresponsal deposit is not one', () => {
    expect(isWithdrawal(draft(entry('k', 'Bancolombia: Retiraste $100.000 en Corresponsal TIENDA LA 10 de tu cuenta *4521.')), [])).toBe(true);
    expect(isWithdrawal(draft(entry('n', 'Nequi: Sacaste $50.000 de tu Nequi en un corresponsal.')), [])).toBe(true);
    expect(isWithdrawal(draft(entry('m', 'Bancolombia: Recibiste una consignacion por $80.000 en corresponsal TIENDA LA 10.')), [])).toBe(false);
  });

  it('not from a credit card: an avance is a debt', () => {
    const d = { ...draft(ATM), paymentMethodId: 'pm-visa' };
    expect(isWithdrawal(d, [{ id: 'pm-visa', type: 'credit' } as never])).toBe(false);
  });

  it('is saved as a move into the wallet, not a spend', () => {
    const tx = toTransaction(draft(ATM), { id: 'x', now: 'n', methods: [], mainCurrency: 'COP', fxRate: 1 })!;
    expect(toCashMove({ ...tx, categoryId: 'cat-alimentacion' })).toMatchObject({ amount: 200_000, categoryId: null, status: 'paid', savingsOut: true });
  });
});

describe('sale de un bolsillo', () => {
  const tx = (): Transaction => toTransaction(draft(LUNCH), { id: 'x', now: 'n', methods: [], mainCurrency: 'COP', fxRate: 1 })!;

  it('a pocket pays the spend, up to what it holds', () => {
    expect(payFromPocket(tx(), 'p1', 900_000)).toMatchObject({ amount: 500_000, pocketId: 'p1', fundedAmount: 500_000 });
    expect(payFromPocket(tx(), null, 200_000)).toMatchObject({ pocketId: null, fundedAmount: 200_000 });
    expect(payFromPocket(tx(), 'p1', 0).fundedAmount).toBeUndefined();
  });

  it('a retiro from a pocket lowers it and goes to the wallet', () => {
    expect(payFromPocket(toCashMove(tx()), 'p1', 900_000)).toMatchObject({ savingsOut: true, categoryId: null, pocketId: 'p1', fundedAmount: 500_000 });
  });

  it('never an income or an Ahorro row', () => {
    expect(payFromPocket({ ...tx(), type: 'income' }, 'p1', 900_000).fundedAmount).toBeUndefined();
    expect(payFromPocket({ ...tx(), categoryId: 'cat-ahorro' }, 'p1', 900_000).fundedAmount).toBeUndefined();
  });
});
