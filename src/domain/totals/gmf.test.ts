import { expect, it } from 'vitest';
import { gmfEstimate } from './gmf';
import type { Transaction } from '../types';

it('4×1000: solo lo que salió de débito o transferencia', () => {
  const t = (amount: number, paymentMethodId: string) => ({ type: 'expense', amount, paymentMethodId }) as Transaction;
  const types = new Map([['deb', 'debit'], ['tc', 'credit'], ['cash', 'cash'], ['tr', 'transfer']] as const);
  expect(gmfEstimate([t(1_000_000, 'deb'), t(500_000, 'tc'), t(200_000, 'cash'), t(250_000, 'tr')], types)).toBe(5_000);
});
