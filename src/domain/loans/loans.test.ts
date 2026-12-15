import { describe, expect, it } from 'vitest';
import { countsInAnalytics, isLoanTx, loanIdOf, type Transaction } from '../types';
import { everyday } from '../period/today';
import { loanBackRow, loanPlan, loanSchedule, monthlyRate, loanOutId, loanOutRow, loanPaymentId, loanPaymentRow, loanPayments, loanState, sortLoans, totalLeft, whatsappLink } from './loans';
import type { Loan } from '@/features/loans/types';

const NOW = '2026-12-14T15:00:00.000Z';
const loan = (over: Partial<Loan> = {}): Loan => ({
  id: 'l1', direction: 'lent', person: 'Juan', amount: 200_000, date: '2026-11-28', createdAt: NOW, updatedAt: NOW, ...over,
});
const pay = (l: Loan, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ ...loanPaymentRow(l, amount, '2026-12-02', 'Abono', NOW, `loan:${l.id}:${amount}${extra.id ?? ''}`), ...extra, id: `loan:${l.id}:${amount}${extra.id ?? ''}` });

describe('préstamos', () => {
  it('lo pagado suma abonos del tipo correcto, sin el préstamo ni los cancelados', () => {
    const l = loan();
    const rows = [
      loanOutRow(l, 'Préstamo a Juan', NOW),
      pay(l, 50_000),
      pay(l, 30_000, { status: 'cancelled' }),
      pay(l, 10_000, { type: 'expense' }),
      pay(loan({ id: 'l2' }), 70_000),
    ];
    expect(loanPayments(l, rows).map((r) => r.amount)).toEqual([50_000]);
    expect(loanState(l, rows)).toEqual({ paid: 50_000, total: 200_000, left: 150_000, over: 0, settled: false });
  });

  it('pagado de más: saldado, nunca un falta negativo', () => {
    const l = loan({ amount: 100_000 });
    expect(loanState(l, [pay(l, 120_000)])).toEqual({ paid: 120_000, total: 100_000, left: 0, over: 20_000, settled: true });
  });

  it('Debo cuenta los gastos', () => {
    const l = loan({ direction: 'borrowed', amount: 500_000 });
    const rows = [loanOutRow(l, 'Préstamo de Mamá', NOW), pay(l, 100_000), pay(l, 100_000, { id: 'b' })];
    expect(rows[0]!.type).toBe('income');
    expect(rows[1]!.type).toBe('expense');
    expect(loanState(l, rows).left).toBe(300_000);
    expect(totalLeft([l, loan()], rows, 'borrowed')).toBe(300_000);
    expect(totalLeft([l, loan()], rows, 'lent')).toBe(200_000);
  });

  it('los movimientos de préstamo quedan pagados y fuera de Análisis y de "Hoy llevas"', () => {
    const l = loan({ date: '2026-12-14' });
    const out = loanOutRow(l, 'Préstamo a Juan', '2026-12-14T12:00:00');
    expect(out).toMatchObject({ id: loanOutId('l1'), status: 'paid', type: 'expense', amount: 200_000, date: '2026-12-14', categoryId: null });
    expect(isLoanTx(out)).toBe(true);
    expect(countsInAnalytics(out)).toBe(false);
    expect(everyday(out, '2026-12-14')).toBe(false);
    expect(countsInAnalytics({ ...out, id: 'otro' })).toBe(true);
  });

  it('editar el préstamo mueve su movimiento y conserva lo que se cambió en Movimientos', () => {
    const l = loan();
    const prev = { ...loanOutRow(l, 'Préstamo a Juan', NOW), concept: 'Le presté a Juan', paymentMethodId: 'pm-1' };
    const next = loanOutRow({ ...l, amount: 250_000, date: '2026-11-30' }, 'Préstamo a Juan', '2026-12-15T00:00:00.000Z', prev);
    expect(next).toMatchObject({ amount: 250_000, date: '2026-11-30', concept: 'Le presté a Juan', paymentMethodId: 'pm-1', createdAt: NOW });
  });

  it('ids de abono distintos en dos teléfonos al mismo tiempo', () => {
    const a = loanPaymentId('l1', NOW, () => 0.1);
    const b = loanPaymentId('l1', NOW, () => 0.9);
    expect(a).not.toBe(b);
    expect(loanIdOf({ id: a })).toBe('l1');
    expect(loanIdOf({ id: loanOutId('abc-1') })).toBe('abc-1');
    expect(loanIdOf({ id: 'cardpay:x:y' })).toBeNull();
    expect(a.length).toBeLessThanOrEqual(64);
  });

  it('ordena: abiertos por fecha de pago, sin fecha después, saldados al final', () => {
    const a = loan({ id: 'a', dueDate: '2026-12-20' });
    const b = loan({ id: 'b' });
    const c = loan({ id: 'c', dueDate: '2026-12-18', amount: 10 });
    const d = loan({ id: 'd', dueDate: '2026-12-25' });
    expect(sortLoans([b, a, c, d], [pay(c, 10)]).map((x) => x.id)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('WhatsApp abre con el texto y sin número', () => {
    expect(whatsappLink('Hola Juan, ¿cuándo?')).toBe('https://wa.me/?text=Hola%20Juan%2C%20%C2%BFcu%C3%A1ndo%3F');
  });
});

describe('préstamos y lo que ya existe', () => {
  it('un préstamo que entra no es "Llegó tu pago"', async () => {
    const { payToSplit } = await import('../period/today');
    const l = loan({ direction: 'borrowed', amount: 500_000, date: '2026-12-14' });
    const row = { ...loanOutRow(l, 'Préstamo de Mamá', NOW), chargePeriodKey: '2026-12-Q1' } as Transaction & { chargePeriodKey: string };
    const salary = { ...row, id: 'pay', concept: 'Sueldo' };
    expect(payToSplit([row] as never, '2026-12-Q1', 500_000, '2026-12-14', new Set())).toBeNull();
    expect(payToSplit([salary] as never, '2026-12-Q1', 500_000, '2026-12-14', new Set())?.id).toBe('pay');
  });
});

describe('préstamos con tasa y plazo', () => {
  it('cuota fija como el banco: 1.000.000 al 2 % mensual en 12 meses', () => {
    expect(loanPlan({ amount: 1_000_000, rate: 2, months: 12 })).toEqual({ monthlyInterest: 20_000, installment: 94_560, total: 1_134_720, interest: 134_720 });
  });

  it('solo meses: partes iguales; solo tasa: intereses del mes; nada: sin plan', () => {
    expect(loanPlan({ amount: 300_000, months: 3 })).toEqual({ monthlyInterest: 0, installment: 100_000, total: 300_000, interest: 0 });
    expect(loanPlan({ amount: 1_000_000, rate: 2 })).toEqual({ monthlyInterest: 20_000 });
    expect(loanPlan({ amount: 1_000_000 })).toBeNull();
  });

  it('efectiva anual pasa a su tasa mensual equivalente', () => {
    expect(monthlyRate(12.68, 'yearly')).toBeCloseTo(0.01, 4);
    expect(monthlyRate(2)).toBe(0.02);
  });

  it('lo que falta incluye los intereses y las cuotas se marcan con lo abonado', () => {
    const l = loan({ amount: 1_000_000, rate: 2, months: 12, date: '2026-01-31' });
    const st = loanState(l, [pay(l, 94_560 * 2)]);
    expect(st).toMatchObject({ total: 1_134_720, left: 1_134_720 - 189_120, settled: false });
    const cs = loanSchedule(l, st.paid);
    expect(cs).toHaveLength(12);
    expect(cs.slice(0, 3).map((c) => [c.date, c.done])).toEqual([['2026-02-28', true], ['2026-03-31', true], ['2026-04-30', false]]);
    expect(cs.reduce((s, c) => s + c.amount, 0)).toBe(1_134_720);
  });

  it('prestado desde un bolsillo: el bolsillo lo paga y el abono puede volver a él', () => {
    const l = loan({ pocketId: 'p1' });
    const out = loanOutRow(l, 'Préstamo a Juan', NOW);
    expect(out).toMatchObject({ pocketId: 'p1', fundedAmount: 200_000, type: 'expense' });
    expect(loanOutRow(loan(), 'x', NOW).fundedAmount).toBeUndefined();
    expect(loanOutRow(loan({ direction: 'borrowed', pocketId: 'p1' }), 'x', NOW).fundedAmount).toBeUndefined();
    const p = pay(l, 50_000);
    const back = loanBackRow(p, 'p1', 'Abono de Juan a Viaje');
    expect(back).toMatchObject({ id: `${p.id}:sav`, type: 'expense', categoryId: 'cat-ahorro', pocketId: 'p1', amount: 50_000 });
    expect(loanIdOf(back)).toBe('l1');
    // The twin is an expense: it never counts as a payment of a Me deben loan.
    expect(loanState(l, [p, back]).paid).toBe(50_000);
  });
});
