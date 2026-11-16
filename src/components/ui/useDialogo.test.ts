import { describe, expect, it } from 'vitest';
import { dialogStack } from './useDialogo';

// Audit 2026-11-15 FE-7: with two dialogs open, only the top one acts on
// Escape or Tab; closing it hands the keys back to the one underneath.
describe('dialog stack', () => {
  it('only the newest dialog is on top', () => {
    const under = dialogStack.open();
    const top = dialogStack.open();
    expect(dialogStack.isTop(top)).toBe(true);
    expect(dialogStack.isTop(under)).toBe(false);
    dialogStack.close(top);
    expect(dialogStack.isTop(under)).toBe(true);
    dialogStack.close(under);
  });

  it('closing one in the middle keeps the top one', () => {
    const a = dialogStack.open();
    const b = dialogStack.open();
    const c = dialogStack.open();
    dialogStack.close(b);
    expect(dialogStack.isTop(c)).toBe(true);
    dialogStack.close(c);
    expect(dialogStack.isTop(a)).toBe(true);
    dialogStack.close(a);
    dialogStack.close(a);
  });
});
