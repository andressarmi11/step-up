import { describe, expect, it } from 'vitest';
import { countsInAnalytics, isLoanTx, loanIdOf, type Transaction } from '../types';
import { everyday } from '../period/today';
import { loanOutId, loanOutRow, loanPaymentId, loanPaymentRow, loanPayments, loanState, sortLoans, totalLeft, whatsappLink } from './loans';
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
    expect(loanState(l, rows)).toEqual({ paid: 50_000, left: 150_000, over: 0, settled: false });
  });

  it('pagado de más: saldado, nunca un falta negativo', () => {
    const l = loan({ amount: 100_000 });
    expect(loanState(l, [pay(l, 120_000)])).toEqual({ paid: 120_000, left: 0, over: 20_000, settled: true });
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
