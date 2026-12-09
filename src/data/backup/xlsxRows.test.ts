import { describe, expect, it } from 'vitest';
import {
  settingsRows, paymentMethodRows, transactionRows, recurringRows,
} from './xlsxRows';
import type { Backup } from './schema';
import type { Cell } from './xlsxRows';

/** SheetData is a union; in these sheets every cell is an object. */
function cell(row: readonly unknown[] | undefined, i: number): Cell {
  return (row as Cell[])[i]!;
}

function backup(over: Partial<Backup> = {}): Backup {
  return {
    schemaVersion: 1,
    exportedAt: '2026-09-26T00:00:00.000Z',
    settings: [{
      id: 'singleton', displayName: 'Andrés', currency: 'COP', locale: 'es-CO',
      payDays: [10, 25], defaultPaymentMethodId: null, reminderDefaultDaysBefore: 1,
      theme: 'system', onboardedAt: null, updatedAt: '',
    }],
    categories: [{
      id: 'cat-hogar', name: 'Hogar', icon: '🏠', color: '#000', kind: 'expense',
      isArchived: false, sortOrder: 0, updatedAt: '',
    }],
    paymentMethods: [{
      id: 'tc-1', type: 'credit', name: 'Visa', isDefault: false,
      cutoffDay: 15, paymentDay: 2, creditLimit: 5_000_000, updatedAt: '',
    }],
    transactions: [],
    recurringRules: [],
    budgets: [],
    reminders: [],
    ...over,
  } as Backup;
}

function tx(over: Record<string, unknown> = {}) {
  return {
    id: 'a', type: 'expense', concept: 'Mercado', amount: 120_000, date: '2026-09-20',
    categoryId: 'cat-hogar', paymentMethodId: 'tc-1', status: 'pending',
    quincenaKey: null, createdAt: '', updatedAt: '', ...over,
  };
}

describe('filasDeMovimientos', () => {
  it('resolves ids to names, never leaves the raw UUID', () => {
    const [, row] = transactionRows(backup({ transactions: [tx()] as never }));
    expect(cell(row, 3).value).toBe('Hogar');
    expect(cell(row, 4).value).toBe('Visa');
  });

  /* A deleted category leaves the cell empty. Showing the id would be
     noise nobody can interpret when opening the file. */
  it('an id that no longer exists leaves the cell empty', () => {
    const [, row] = transactionRows(backup({ transactions: [tx({ categoryId: 'cat-fantasma' })] as never }));
    expect(cell(row, 3).value).toBeUndefined();
  });

  it('translates statuses to Spanish', () => {
    const [, row] = transactionRows(backup({ transactions: [tx({ status: 'scheduled' })] as never }));
    expect(cell(row, 5).value).toBe('Programado');
  });

  /* What makes the file useful: if the amount goes as text, Excel won't
     sum it, which is exactly what people open it for. */
  it('the amount goes as a NUMBER, not as formatted text', () => {
    const [, row] = transactionRows(backup({ transactions: [tx()] as never }));
    expect(cell(row, 6).value).toBe(120_000);
    expect(cell(row, 6).type).toBe(Number);
  });

  it('the date goes as a date, without shifting a day due to timezone', () => {
    const [, row] = transactionRows(backup({ transactions: [tx()] as never }));
    const f = cell(row, 0).value as Date;
    expect(f.getUTCFullYear()).toBe(2026);
    expect(f.getUTCMonth() + 1).toBe(9);
    expect(f.getUTCDate()).toBe(20);
  });

  it('the installment goes in its own column, not glued to the concept', () => {
    const [, row] = transactionRows(backup({
      transactions: [tx({ installmentNumber: 3, installmentCount: 12 })] as never,
    }));
    expect(cell(row, 2).value).toBe('Mercado');
    expect(cell(row, 9).value).toBe('3 de 12');
  });

  it('a normal transaction does not invent an installment', () => {
    const [, row] = transactionRows(backup({ transactions: [tx()] as never }));
    expect(cell(row, 9).value).toBeUndefined();
  });

  it('exports "Sale la plata" when the money was moved (audit 2026-12-09, FIN-12)', () => {
    const [header, row] = transactionRows(backup({ transactions: [tx({ payOn: '2026-10-25' })] as never }));
    expect(cell(header, 8).value).toBe('Sale la plata');
    expect((cell(row, 8).value as Date).getUTCDate()).toBe(25);
  });

  /* It's a file, not a balance: cancelled ones are kept too. */
  it('cancelled transactions are exported too', () => {
    const rows = transactionRows(backup({ transactions: [tx({ status: 'cancelled' })] as never }));
    expect(rows).toHaveLength(2);
    expect(cell(rows[1], 5).value).toBe('Cancelado');
  });

  it('sorts by date', () => {
    const rows = transactionRows(backup({
      transactions: [tx({ id: 'b', date: '2026-09-25' }), tx({ id: 'a', date: '2026-09-01' })] as never,
    }));
    expect((cell(rows[1], 0).value as Date).getUTCDate()).toBe(1);
    expect((cell(rows[2], 0).value as Date).getUTCDate()).toBe(25);
  });
});

describe('the other sheets', () => {
  it('payment methods bring the credit limit as a number', () => {
    const [, row] = paymentMethodRows(backup());
    expect(cell(row, 0).value).toBe('Visa');
    expect(cell(row, 4).value).toBe(5_000_000);
  });

  it('settings dumps the pay dates in readable form', () => {
    const rows = settingsRows(backup());
    const row = rows.find((f) => cell(f, 0).value === 'Días de pago')!;
    expect(cell(row, 1).value).toBe('10, 25');
  });

  it('recurring rules translate frequency and type', () => {
    const rows = recurringRows(backup({
      recurringRules: [{
        id: 'r', name: 'Arriendo', type: 'expense', amount: 1_500_000, categoryId: 'cat-hogar',
        paymentMethodId: null, frequency: 'monthly', dayOfMonth: 1, isActive: true,
        startDate: '2026-01-01', updatedAt: '',
      }] as never,
    }));
    expect(cell(rows[1], 3).value).toBe('Mensual');
    expect(cell(rows[1], 1).value).toBe('Gasto');
  });
});

import { BackupSchema } from './schema';

describe('custom recurrence in backups', () => {
  const rule = (o: object) => ({
    id: 'r', name: 'Seguro', type: 'expense', amount: 1, categoryId: null, paymentMethodId: null,
    frequency: 'custom', dayOfMonth: 5, startDate: '2026-01-01', isActive: true, updatedAt: '', ...o,
  });
  const parse = (r: object) => BackupSchema.safeParse({ ...backup(), recurringRules: [r] }).success;

  it('zod mirrors the migration CHECKs', () => {
    expect(parse(rule({ interval: { every: 26, unit: 'weeks' } }))).toBe(true);
    expect(parse(rule({ months: [1, 12] }))).toBe(true);
    expect(parse(rule({ interval: { every: 13, unit: 'months' } }))).toBe(false);
    expect(parse(rule({ interval: { every: 27, unit: 'weeks' } }))).toBe(false);
    expect(parse(rule({ months: [13] }))).toBe(false);
    expect(parse(rule({ months: [] }))).toBe(false);
    expect(parse(rule({}))).toBe(false); // custom with no pattern
    expect(parse(rule({ months: [1], interval: { every: 2, unit: 'months' } }))).toBe(false);
    expect(parse(rule({ frequency: 'monthly', months: [1] }))).toBe(false);
    expect(parse(rule({ frequency: 'monthly' }))).toBe(true);
  });

  it('the recurrentes sheet exports the pattern', () => {
    const data = BackupSchema.parse({ ...backup(), recurringRules: [rule({ interval: { every: 2, unit: 'months' } })] });
    const [, row] = recurringRows(data);
    expect(cell(row, 3).value).toBe('Personalizada');
    expect(cell(row, 10).value).toBe('2m');
  });
});

describe('general reminder in backups (migration 0015)', () => {
  const withReminder = (reminder: unknown) => {
    const b = backup();
    return { ...b, settings: [{ ...b.settings[0], reminder }] };
  };

  it('keeps a valid rule and still accepts backups without one', () => {
    const rule = { mode: 'sameDay', days: 1, time: '09:00', sameDay: { kind: 'minutes', value: 30 } };
    expect(BackupSchema.parse(withReminder(rule)).settings[0]!.reminder).toEqual(rule);
    expect(BackupSchema.parse(backup()).settings[0]!.reminder).toBeUndefined();
  });

  it('rejects a malformed rule', () => {
    const bad = [
      'none',
      { mode: 'weekly', days: 1, time: '09:00', sameDay: { kind: 'hours', value: 1 } },
      { mode: 'days', days: 9, time: '09:00', sameDay: { kind: 'hours', value: 1 } },
      { mode: 'days', days: 1, time: '9am', sameDay: { kind: 'hours', value: 1 } },
      { mode: 'sameDay', days: 1, time: '09:00', sameDay: { kind: 'at', value: '25:00' } },
    ];
    for (const r of bad) expect(BackupSchema.safeParse(withReminder(r)).success).toBe(false);
  });
});
