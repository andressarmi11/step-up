/** Test data shaped like the prototype's "Viaje a Cartagena" (1a/6a). Used by the tests only. */
import type { SharedExpense, SharedGroup, SharedMember, SharedSettlement } from './types';

export function member(id: string, extra: Partial<SharedMember> = {}): SharedMember {
  return { id, userId: `u-${id}`, email: null, displayName: id, role: 'member', status: 'active', payAccounts: [], ...extra };
}

export function expense(
  id: string,
  paidBy: string | null,
  amount: number,
  shares: Record<string, number>,
  date = '2026-09-15',
  extra: Partial<SharedExpense> = {},
): SharedExpense {
  return {
    id, concept: id, categoryKey: 'alimentacion', categoryName: null, amount, currency: 'COP', original: null, recurringId: null, paidBy, splitMode: 'exact', date,
    createdAt: `${date}T12:00:00Z`,
    splits: Object.entries(shares).map(([memberId, a]) => ({ memberId, amount: a })),
    ...extra,
  };
}

export function payment(id: string, from: string, to: string, amount: number, date = '2026-09-25'): SharedSettlement {
  return { id, from, to, amount, currency: 'COP', method: 'transfer', date, createdAt: `${date}T12:00:00Z` };
}

export function group(extra: Partial<SharedGroup> = {}): SharedGroup {
  return {
    id: 'g2', name: 'Viaje a Cartagena', type: 'viaje', currency: 'COP', inviteCode: 'CTG26XYZ', createdAt: '2026-09-01T00:00:00Z',
    meId: 'me',
    members: [member('me', { role: 'admin' }), member('sofia'), member('mateo'), member('vale', { userId: null, email: 'vale@x.co', status: 'pending' })],
    expenses: [
      expense('hotel', 'me', 2_400_000, { me: 800_000, sofia: 800_000, mateo: 800_000 }, '2026-09-15'),
      expense('vuelos', 'sofia', 2_130_000, { me: 600_000, sofia: 780_000, mateo: 750_000 }, '2026-09-18'),
      expense('cena', 'mateo', 360_000, { me: 144_000, sofia: 108_000, mateo: 108_000 }, '2026-09-22'),
    ],
    recurring: [],
    settlements: [payment('s1', 'mateo', 'me', 400_000)],
    ...extra,
  };
}
