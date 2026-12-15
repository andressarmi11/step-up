import { describe, expect, it } from 'vitest';
import { endMissing, planCloudReplace, stampBackup, tombstonesToLift, type ExistingRows } from './replaceCloud';
import { makeTombstone } from '../sync/tombstones';
import type { Backup } from './schema';
import type { Budget, Reminder, SavingsPlan } from '@/domain/types';

const OLD = '2026-01-01T00:00:00.000Z';
const NOW = '2026-10-09T12:00:00.000Z';

const category = (id: string) => ({ id, name: id, icon: 'x', color: 'c', kind: 'expense' as const, updatedAt: OLD, isArchived: false, sortOrder: 0 });
const method = (id: string) => ({ id, type: 'cash' as const, name: id, isDefault: false, updatedAt: OLD });
const rule = (id: string) => ({
  id, name: id, type: 'expense' as const, amount: 1, categoryId: null, paymentMethodId: null,
  frequency: 'monthly' as const, dayOfMonth: 1, startDate: '2026-01-01', isActive: true, updatedAt: OLD,
});
const tx = (id: string, extra: Partial<Backup['transactions'][number]> = {}) => ({
  id, type: 'expense' as const, concept: id, amount: 1, date: '2026-01-01', categoryId: null, paymentMethodId: null,
  status: 'paid' as const, quincenaKey: null, createdAt: OLD, updatedAt: OLD, ...extra,
});
const budget = (id: string, categoryId: string, amount = 100): Budget => ({ id, categoryId, year: 2026, month: 1, amount, updatedAt: OLD });
const reminder = (id: string, status: Reminder['status'] = 'scheduled'): Reminder => ({ id, transactionId: id, remindAt: OLD, status, updatedAt: OLD });

function backup(over: Partial<Backup> = {}): Backup {
  return {
    schemaVersion: 1, exportedAt: OLD,
    settings: [{
      id: 'singleton', displayName: '', onboardedAt: null, updatedAt: OLD, currency: 'COP', locale: 'es-CO',
      payDays: [10, 25], defaultPaymentMethodId: null, reminderDefaultDaysBefore: 1, theme: 'system',
    }],
    categories: [category('cat-keep')],
    paymentMethods: [method('pm-keep')],
    transactions: [tx('tx-keep')],
    recurringRules: [rule('rr-keep')],
    budgets: [budget('b-keep', 'cat-keep')],
    reminders: [reminder('tx-keep')],
    savingsPlans: [], savingsPockets: [], savingsMoves: [], trips: [], loans: [],
    ...over,
  };
}

function existing(over: Partial<ExistingRows> = {}): ExistingRows {
  return {
    categories: [], paymentMethods: [], recurringRules: [], transactions: [],
    budgets: [], reminders: [], savingsPlans: [], ...over,
  };
}

describe('planCloudReplace', () => {
  it('tombstones every row the backup does not have, local or cloud', () => {
    const local = existing({
      categories: [category('cat-keep'), category('cat-new')],
      paymentMethods: [method('pm-new')],
      recurringRules: [rule('rr-new')],
      transactions: [tx('tx-keep'), tx('tx-new-local')],
    });
    const cloud = existing({ categories: [category('cat-cloud-only')], transactions: [tx('tx-new-cloud')] });

    const plan = planCloudReplace(backup(), [cloud, local], [], NOW);

    expect(plan.tombstones.map((t) => t.id).sort()).toEqual([
      'categories:cat-cloud-only', 'categories:cat-new', 'paymentMethods:pm-new', 'recurringRules:rr-new',
      'transactions:tx-new-cloud', 'transactions:tx-new-local',
    ]);
    expect(plan.tombstones.every((t) => t.deletedAt === NOW)).toBe(true);
  });

  it('never tombstones a shared-account movement: sync rebuilds those', () => {
    const local = existing({ transactions: [tx('tx-shared', { sharedKind: 'share' }), tx('tx-lent', { sharedKind: 'lent' })] });
    const cloud = existing({ transactions: [{ id: 'tx-shared-cloud', sharedKind: 'reimbursement' }] });

    expect(planCloudReplace(backup(), [cloud, local], [], NOW).tombstones).toEqual([]);
  });

  it('does not repeat a tombstone already recorded, nor one row seen on both sides', () => {
    const both = existing({ categories: [category('cat-gone'), category('cat-dup')] });
    const plan = planCloudReplace(backup(), [both, both], [makeTombstone('categories', 'cat-gone', OLD)], NOW);
    expect(plan.tombstones.map((t) => t.id)).toEqual(['categories:cat-dup']);
  });

  it('zeroes the budgets the backup does not have, keeping the cloud id', () => {
    const cloud = existing({ budgets: [budget('b-cloud-id', 'cat-x'), budget('b-keep-cloud', 'cat-keep')] });
    const local = existing({ budgets: [budget('b-local-id', 'cat-x'), budget('b-zero', 'cat-y', 0)] });

    const plan = planCloudReplace(backup(), [cloud, local], [], NOW);

    // Same category+month as the backup's is the backup's budget; one
    // already at 0 is already deleted.
    expect(plan.budgets).toEqual([{ ...budget('b-cloud-id', 'cat-x'), amount: 0, updatedAt: NOW }]);
  });

  it('dismisses a reminder the backup lacks only when its movement stays', () => {
    const backupWithout = backup({ reminders: [] });
    const cloud = existing({ reminders: [reminder('tx-keep'), reminder('tx-gone'), reminder('tx-keep2', 'dismissed')] });

    const plan = planCloudReplace(backupWithout, [cloud], [], NOW);

    expect(plan.reminders).toEqual([{ ...reminder('tx-keep'), status: 'dismissed', updatedAt: NOW }]);
  });

  it('ends the savings plans only the cloud has', () => {
    const plan: SavingsPlan = { id: 'plan-1', updatedAt: OLD } as SavingsPlan;
    const gone: SavingsPlan = { id: 'plan-2', updatedAt: OLD, deletedAt: OLD } as SavingsPlan;
    const out = planCloudReplace(backup(), [existing({ savingsPlans: [plan, gone] })], [], NOW);
    expect(out.savingsPlans).toEqual([{ ...plan, deletedAt: NOW, updatedAt: NOW }]);
  });

  it('with nothing outside the backup, there is nothing to delete', () => {
    const same = existing({
      categories: [category('cat-keep')], paymentMethods: [method('pm-keep')], recurringRules: [rule('rr-keep')],
      transactions: [tx('tx-keep')], budgets: [budget('b-keep', 'cat-keep')], reminders: [reminder('tx-keep')],
    });
    expect(planCloudReplace(backup(), [same], [], NOW)).toEqual({
      tombstones: [], budgets: [], reminders: [], savingsPlans: [], savingsPockets: [], savingsMoves: [], trips: [], loans: [],
    });
  });
});

describe('stampBackup', () => {
  it('stamps every restored row now, so it beats the cloud copy', () => {
    const out = stampBackup(backup(), NOW);
    for (const rows of [out.settings, out.categories, out.paymentMethods, out.transactions, out.recurringRules, out.budgets, out.reminders]) {
      expect(rows.every((r) => r.updatedAt === NOW)).toBe(true);
    }
  });

  it('leaves shared-account movements as they were', () => {
    const shared = tx('tx-shared', { sharedKind: 'share' });
    const out = stampBackup(backup({ transactions: [shared] }), NOW);
    expect(out.transactions).toEqual([shared]);
  });

  it('does not touch the backup it was given', () => {
    const b = backup();
    stampBackup(b, NOW);
    expect(b.categories[0]!.updatedAt).toBe(OLD);
  });
});

describe('restoring what was deleted after the backup (audit D-2)', () => {
  it('lifts the tombstones of the rows the backup brings back, never a shared movement', () => {
    const tombs = [
      makeTombstone('categories', 'cat-keep', OLD), makeTombstone('transactions', 'tx-keep', OLD),
      makeTombstone('transactions', 'tx-shared', OLD), makeTombstone('categories', 'cat-gone', OLD),
    ];
    const b = backup({ transactions: [tx('tx-keep'), tx('tx-shared', { sharedKind: 'share' })] });
    expect(tombstonesToLift(b, tombs).sort()).toEqual(['categories:cat-keep', 'transactions:tx-keep']);
  });
});

describe('pockets and moves (audit D-1)', () => {
  const pocket = (id: string, deletedAt?: string) => ({ id, name: id, color: 'q10' as const, createdAt: OLD, updatedAt: OLD, ...(deletedAt ? { deletedAt } : {}) });

  it('ends the pockets and moves the backup does not bring, wherever they are', () => {
    const move = { id: 'mv-cloud', fromPocketId: null, toPocketId: 'p-cloud', amount: 5, date: '2026-01-01', updatedAt: OLD };
    const out = planCloudReplace(
      backup({ savingsPockets: [pocket('p-keep')] }),
      [existing({ savingsPockets: [pocket('p-keep'), pocket('p-cloud'), pocket('p-old', OLD)], savingsMoves: [move] })],
      [], NOW,
    );
    expect(out.savingsPockets).toEqual([{ ...pocket('p-cloud'), deletedAt: NOW, updatedAt: NOW }]);
    expect(out.savingsMoves).toEqual([{ ...move, deletedAt: NOW, updatedAt: NOW }]);
  });

  it('keeps a savings plan the backup brings', () => {
    const plan = { id: 'plan-1', updatedAt: OLD } as SavingsPlan;
    const out = planCloudReplace(backup({ savingsPlans: [plan] as Backup['savingsPlans'] }), [existing({ savingsPlans: [plan] })], [], NOW);
    expect(out.savingsPlans).toEqual([]);
  });

  it('endMissing ignores rows seen twice and the ones already deleted', () => {
    expect(endMissing([], [[pocket('a'), pocket('b', OLD)], [pocket('a')]], NOW)).toEqual([{ ...pocket('a'), deletedAt: NOW, updatedAt: NOW }]);
  });
});
