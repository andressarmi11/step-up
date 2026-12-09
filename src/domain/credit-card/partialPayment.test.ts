import { describe, expect, it } from 'vitest';
import { partialPayment, statementTotal } from './partialPayment';
import { calculateAvailableCredit } from './availableCredit';
import { groupByCycle } from './groupByCycle';
import { countsInAnalytics, type PaymentMethod, type Transaction } from '../types';

const card: PaymentMethod = { id: 'visa', type: 'credit', name: 'Visa', isDefault: false, cutoffDay: 15, paymentDay: 2, creditLimit: 1_000_000, updatedAt: '' };
const tx = (id: string, amount: number, type: 'expense' | 'income' = 'expense'): Transaction => ({
  id, type, concept: id, amount, date: '2026-10-05', categoryId: null, paymentMethodId: 'visa', status: 'pending',
  quincenaKey: null, cycleCutoffDate: '2026-10-15', cyclePaymentDate: '2026-11-02', createdAt: '', updatedAt: '',
});
const words = { here: 'Pasa al siguiente extracto', next: 'Saldo del extracto anterior' };

describe('tarjeta: devoluciones y pago parcial', () => {
  it('una devolución resta del extracto y libera cupo', () => {
    const rows = [tx('a', 300_000), tx('r', 50_000, 'income')];
    expect(groupByCycle(rows)[0]!.total).toBe(250_000);
    expect(calculateAvailableCredit(card, rows, '2026-11-01')!.used).toBe(250_000);
  });

  it('pagar una parte pasa el resto al siguiente extracto', () => {
    const rows = [tx('a', 300_000), tx('b', 200_000)];
    const out = partialPayment(card, '2026-11-02', rows, 350_000, words, 'now')!;
    expect(out.filter((t) => t.status === 'paid')).toHaveLength(3);
    const next = out.find((t) => t.id.endsWith(':next'))!;
    expect(next).toMatchObject({ amount: 150_000, status: 'pending', cyclePaymentDate: '2026-12-02', type: 'expense' });
    expect(groupByCycle(out).map((g) => [g.paymentDate, g.total])).toEqual([['2026-11-02', 350_000], ['2026-12-02', 150_000]]);
    expect(calculateAvailableCredit(card, out, '2026-11-02')!.used).toBe(150_000);
    expect(out.filter(countsInAnalytics).map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('volver a pagar el mismo extracto reescribe las mismas filas', () => {
    const first = partialPayment(card, '2026-11-02', [tx('a', 500_000)], 100_000, words, 'now')!;
    const here = first.filter((t) => t.cyclePaymentDate === '2026-11-02');
    expect(statementTotal('visa', '2026-11-02', here)).toBe(500_000);
    const again = partialPayment(card, '2026-11-02', here, 200_000, words, 'now')!;
    expect(again.find((t) => t.id.endsWith(':next'))!.amount).toBe(300_000);
  });

  it('pagar todo o nada no es un pago parcial', () => {
    expect(partialPayment(card, '2026-11-02', [tx('a', 100_000)], 100_000, words, 'now')).toBeNull();
    expect(partialPayment(card, '2026-11-02', [tx('a', 100_000)], 0, words, 'now')).toBeNull();
  });
});

describe('dos pagos parciales del mismo extracto (audit 2026-12-09, FIN-8)', () => {
  it('extracto 1.000, pago 300, compra 100, pago 200: el resto es 600', () => {
    const first = partialPayment(card, '2026-11-02', [tx('a', 1_000)], 300, words, 'now')!;
    const pay1 = { ...tx('cardpay:visa:2026-11-02:1', 300), paymentMethodId: 'bank', status: 'paid' as const, categoryId: null, savingsOut: true };
    const here = [...first.filter((t) => t.cyclePaymentDate === '2026-11-02'), tx('b', 100), pay1];
    const second = partialPayment(card, '2026-11-02', here, 200, words, 'now')!;
    expect(second.find((t) => t.id.endsWith(':next'))!.amount).toBe(600);
    expect(second.some((t) => t.id.startsWith('cardpay:'))).toBe(false);
  });
});
