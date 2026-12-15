import { describe, expect, it } from 'vitest';
import { BackupSchema, RecurringRuleSchema, SavingsMoveSchema, SavingsPlanSchema, SavingsPocketSchema, SettingsSchema, TransactionSchema, TripSchema } from './schema';
import type { RecurringRule, SavingsPlan, Settings, Transaction } from '@/domain/types';
import type { SavingsMove, SavingsPocket } from '@/features/pockets/types';
import type { Trip } from '@/features/trips/types';

/**
 * zod drops every key it doesn't declare. A field added to the model and not
 * to the backup got lost on restore: savingsOut turned each "Sacar" into an
 * "Ingresar" (audit D-1). These samples are `Required<…>` of the real types,
 * so a new field fails typecheck here until the schema learns it too.
 */
const RULE = { mode: 'days', days: 1, time: '09:00', sameDay: { kind: 'hours', value: 1 } } as const;

const tx: Required<Transaction> = {
  id: 't1', type: 'expense', concept: 'Sacar', amount: 100, date: '2026-10-01', categoryId: 'cat-ahorro',
  paymentMethodId: null, status: 'paid', notes: 'n', cycleCutoffDate: '2026-10-15', cyclePaymentDate: '2026-11-02',
  installmentGroupId: 'g', installmentNumber: 1, installmentCount: 3, purchaseDate: '2026-10-01', quincenaKey: '2026-10-A', payOn: '2026-10-20', carryManual: true,
  time: '08:30', reminder: RULE, source: 'sms', sourceLabel: 'Bancolombia', recurringRuleId: 'r1', periodKey: '2026-10',
  currency: 'USD', originalAmount: 1, fxRate: 4000, sharedKind: 'share', sharedGroupId: 'sg', sharedExpenseId: 'se',
  sharedSettlementId: 'ss', savingsOut: true, pocketId: 'p1', tripId: 't1', fundedAmount: 5, createdAt: 'c', updatedAt: 'u',
};

const settings: Required<Settings> = {
  id: 'singleton', displayName: 'Root', currency: 'COP', locale: 'es-CO', payDays: [15, 30], defaultPaymentMethodId: null,
  reminderDefaultDaysBefore: 1, reminder: RULE, theme: 'dark', quickCurrencies: ['USD'], extraCurrencies: ['JPY'], onboardedAt: 'o',
  payInfo: { bank: 'B', accountType: 'savings', number: '1' }, payAccounts: [{ bank: 'B', accountType: 'savings', number: '1' }],
  savingsOpening: 500_000, savingsOpeningSince: '2026-01-01', ignoredMerchants: ['RAPPI'], payDayShift: 'before', inboxDigest: false, dailyNudge: true, weeklySummary: false, homeView: 'calendar',
  reconcileMark: { date: '2026-11-10', at: '2026-11-10T15:00:00Z', balance: 1_000_000, implied: 250_000, adjustId: 'adj' },
  fieldsAt: { reconcileMark: '2026-11-10T15:00:00Z' }, updatedAt: 'u',
};

const rule: Required<RecurringRule> = {
  id: 'r1', name: 'Ahorro', type: 'expense', amount: 1, categoryId: 'cat-ahorro', paymentMethodId: null, frequency: 'custom',
  dayOfMonth: 5, dayOfWeek: 1, interval: { every: 2, unit: 'months' }, months: [1], startDate: '2026-01-01', endDate: '2027-01-01',
  isActive: true, pocketId: 'p1', currency: 'USD', originalAmount: 1, fxRate: 4000, updatedAt: 'u',
};

const plan: Required<SavingsPlan> = {
  id: 'pl', mode: 'goal', intensity: 'balanced', locked: ['cat-hogar'], unit: 'months', n: 6, untilGoal: true,
  startDate: '2026-10-01', endDate: '2027-04-01', monthlyTarget: 1, requestedMonthly: null, goalName: 'Viaje', goalAmount: 9,
  prevBudgets: [{ id: 'b', categoryId: 'c', year: 2026, month: 1, amount: 1, updatedAt: 'u' }],
  cuts: [{ categoryId: 'c', avg: 1, cut: 1, limit: 1 }], goalCategoryId: null, goalMonthly: 1, closedAt: 'x', deletedAt: 'x',
  createdAt: 'c', updatedAt: 'u',
};
const pocket: Required<SavingsPocket> = { id: 'p1', name: 'Viaje', goal: 3, targetDate: '2027-06-20', color: 'q25', createdAt: 'c', updatedAt: 'u', deletedAt: 'd' };
const move: Required<SavingsMove> = { id: 'm1', fromPocketId: null, toPocketId: 'p1', amount: 5, date: '2026-10-02', updatedAt: 'u', deletedAt: 'd' };
const trip: Required<Trip> = {
  id: 'tr', name: 'Cartagena', startDate: '2026-12-01', endDate: '2026-12-08', budget: 9, fund: { pocketId: 'p1', amount: null },
  autoTag: true, createdAt: 'c', updatedAt: 'u', deletedAt: 'd',
};

describe('backup schema keeps every field of the model', () => {
  it.each([
    ['transaction', TransactionSchema, tx],
    ['settings', SettingsSchema, settings],
    // custom takes interval OR months, never both.
    ['recurring rule', RecurringRuleSchema, { ...rule, months: undefined }],
    ['savings plan', SavingsPlanSchema, plan],
    ['pocket', SavingsPocketSchema, pocket],
    ['move', SavingsMoveSchema, move],
    ['trip', TripSchema, trip],
  ] as const)('%s', (_name, schema, sample) => {
    expect((schema as { parse(v: unknown): unknown }).parse(sample)).toEqual(sample);
  });

  it('a version 1 backup (no plans or pockets) still imports, with none', () => {
    const parsed = BackupSchema.parse({
      schemaVersion: 1, exportedAt: 'x', settings: [settings], categories: [], paymentMethods: [],
      transactions: [tx], recurringRules: [], budgets: [], reminders: [],
    });
    expect(parsed.savingsPockets).toEqual([]);
    expect(parsed.savingsMoves).toEqual([]);
    expect(parsed.savingsPlans).toEqual([]);
    expect(parsed.trips).toEqual([]);
    expect(parsed.transactions[0]!.savingsOut).toBe(true);
  });
});
