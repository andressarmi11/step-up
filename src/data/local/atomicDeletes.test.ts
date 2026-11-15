import { describe, expect, it } from 'vitest';
import src from './localRepository.ts?raw';

/**
 * Audit 2026-11-10 (QA-1): a delete was three loose writes, so a reload right
 * after it could drop the row and lose its tombstone, and the deleted
 * recurring came back. No fake-indexeddb in this repo, so guarded statically:
 * each delete is one Dexie transaction, writes the tombstone first and only
 * touches the tables it lists.
 */
describe('deletes are atomic', () => {
  const cases = [['deleteTransaction', 'transactions'], ['deleteCategory', 'categories'], ['deletePaymentMethod', 'paymentMethods']] as const;
  for (const [fn, entity] of cases) {
    it(fn, () => {
      const start = src.indexOf(`  ${fn}: (id) => db.transaction('rw', [`);
      expect(start, `${fn} runs inside db.transaction`).toBeGreaterThan(-1);
      const body = src.slice(start, src.indexOf('\n  }),', start)).replace(/^\s*\/\/.*$/gm, '');
      const listed = /db\.transaction\('rw', \[([^\]]+)\]/.exec(body)![1]!.match(/db\.(\w+)/g)!.map((x) => x.slice(3));
      expect(listed).toContain('deletions');
      const used = new Set([...body.matchAll(/\bdb\.(\w+)/g)].map((m) => m[1]!));
      used.delete('transaction');
      for (const t of used) expect(listed, `db.${t} used inside ${fn}`).toContain(t);
      if (fn !== 'deletePaymentMethod') {
        expect(body.indexOf(`deleteWithTombstone('${entity}'`)).toBeLessThan(body.indexOf(`db.${entity}.delete(`));
      }
    });
  }
});

describe('deleting a card (audit 2026-11-15, BE-1)', () => {
  it('re-seals the movements it releases, so the next push sends them with null', () => {
    const start = src.indexOf('  deletePaymentMethod: (id) =>');
    const body = src.slice(start, src.indexOf('\n  }),', start));
    expect(body).toContain('seal({ ...tx, paymentMethodId: null })');
    expect(body).not.toContain('.modify({ paymentMethodId: null })');
  });
});
