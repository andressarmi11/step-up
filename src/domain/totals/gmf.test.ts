import { expect, it } from 'vitest';
import { gmfEstimate } from './gmf';
import type { Transaction } from '../types';

it('4×1000: solo lo que salió de débito o transferencia', () => {
  const t = (amount: number, paymentMethodId: string) => ({ type: 'expense', amount, paymentMethodId }) as Transaction;
  const types = new Map([['deb', 'debit'], ['tc', 'credit'], ['cash', 'cash'], ['tr', 'transfer']] as const);
  expect(gmfEstimate([t(1_000_000, 'deb'), t(500_000, 'tc'), t(200_000, 'cash'), t(250_000, 'tr')], types)).toBe(5_000);
});

it('4×1000: sin anulados y con retiros y pagos de tarjeta desde la cuenta (FIN-10)', () => {
  const types = new Map([['deb', 'debit'], ['tc', 'credit']] as const);
  const spend = [
    { type: 'expense', amount: 1_000_000, paymentMethodId: 'deb', status: 'cancelled' },
    { type: 'expense', amount: 100_000, paymentMethodId: 'deb', status: 'paid' },
  ] as Transaction[];
  const moves = [{ type: 'expense', amount: 500_000, paymentMethodId: 'deb', status: 'paid', savingsOut: true }] as Transaction[];
  expect(gmfEstimate(spend, types)).toBe(400);
  expect(gmfEstimate(spend, types, moves)).toBe(2_400);
});
