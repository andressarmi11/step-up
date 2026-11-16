import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, RELOAD_MARK } from './ErrorBoundary';

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe('ErrorBoundary', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('reloads by itself again after a second deploy in the same session (FE-13)', () => {
    vi.useFakeTimers();
    const reload = vi.fn();
    vi.stubGlobal('sessionStorage', fakeStorage());
    vi.stubGlobal('window', { location: { reload } });
    const stale = new Error('Failed to fetch dynamically imported module');

    // First deploy: reloads once and leaves the mark.
    new ErrorBoundary({ children: null }).componentDidCatch(stale);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(RELOAD_MARK)).toBe('1');

    // The reloaded page mounts fine: the mark goes away a moment later.
    const ok = new ErrorBoundary({ children: null });
    ok.componentDidMount();
    vi.advanceTimersByTime(5000);
    expect(sessionStorage.getItem(RELOAD_MARK)).toBeNull();

    // Second deploy: reloads by itself again, no error screen.
    ok.componentDidCatch(stale);
    expect(reload).toHaveBeenCalledTimes(2);

    // But a reload that didn't fix it doesn't loop.
    new ErrorBoundary({ children: null }).componentDidCatch(stale);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
