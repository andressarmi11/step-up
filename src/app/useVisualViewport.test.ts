import { describe, expect, it } from 'vitest';
import { boxFor } from './useVisualViewport';

describe('boxFor', () => {
  it('no keyboard: the whole screen', () => {
    expect(boxFor(0, 844, 844)).toEqual({ top: 0, height: 844, keyboard: false });
  });
  it('keyboard open: only the part above it, wherever iOS scrolled', () => {
    expect(boxFor(120, 480, 844)).toEqual({ top: 120, height: 480, keyboard: true });
  });
  it('a hidden toolbar is not a keyboard', () => {
    expect(boxFor(0, 790, 844).keyboard).toBe(false);
  });
});
