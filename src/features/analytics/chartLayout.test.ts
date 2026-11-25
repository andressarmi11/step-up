import { beforeEach, describe, expect, it } from 'vitest';

/* The vitest environment is 'node' (see vite.config.ts), so there is no
   localStorage. It's mocked here instead of adding jsdom as a dependency
   for a single test file. */
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => { store.clear(); },
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

beforeEach(() => store.clear());

import {
  toggleHidden, readChartLayout, readCollapsed, saveCollapsed, saveChartLayout, move, moveTo, reorderWithin, addCustom, removeCustom,
  originalLayout, DEFAULT_ORDER, OPTIONAL_CHARTS, FACTORY_LAYOUT, type ChartId,
} from './chartLayout';

describe('mover', () => {
  const order: ChartId[] = ['spend-by-category', 'budgets', 'fixed-vs-variable'];

  it('moves a chart up one position', () => {
    expect(move(order, 'budgets', -1)).toEqual(['budgets', 'spend-by-category', 'fixed-vs-variable']);
  });

  it('moves a chart down one position', () => {
    expect(move(order, 'budgets', 1)).toEqual(['spend-by-category', 'fixed-vs-variable', 'budgets']);
  });

  it('the first one cannot move up and the last one cannot move down', () => {
    expect(move(order, 'spend-by-category', -1)).toEqual(order);
    expect(move(order, 'fixed-vs-variable', 1)).toEqual(order);
  });

  it("doesn't crash with an id that isn't there", () => {
    expect(move(order, 'by-method', -1)).toEqual(order);
  });
});

describe('alternarOculto', () => {
  it('hides and shows again', () => {
    const one = toggleHidden([], 'by-method');
    expect(one).toEqual(['by-method']);
    expect(toggleHidden(one, 'by-method')).toEqual([]);
  });
});

describe('leerDisposicion', () => {
  it('with nothing saved returns the factory order', () => {
    localStorage.clear();
    expect(readChartLayout().order).toEqual(DEFAULT_ORDER);
  });

  /* The case that matters as the app evolves: someone arranged their
     order months ago and a new chart got added afterward. Without
     reconciling, that chart would stay invisible forever. */
  it("appends at the end the charts that weren't there when it was saved", () => {
    localStorage.setItem('step-up:analytics-layout',
      JSON.stringify({ order: ['by-method', 'spend-by-category'], hiddenIds: [], v: 2 }));
    const { order } = readChartLayout();
    expect(order.slice(0, 2)).toEqual(['by-method', 'spend-by-category']);
    expect(order).toHaveLength(DEFAULT_ORDER.length);
    expect(new Set(order)).toEqual(new Set(DEFAULT_ORDER));
  });

  it('discards ids that no longer exist', () => {
    localStorage.setItem('step-up:analytics-layout',
      JSON.stringify({ order: ['fantasma', 'budgets'], hiddenIds: ['otro-fantasma'] }));
    const d = readChartLayout();
    expect(d.order).not.toContain('fantasma');
    // Only the optional charts, which start hidden.
    expect(d.hiddenIds).toEqual(OPTIONAL_CHARTS);
  });

  it("corrupt JSON doesn't break the screen", () => {
    localStorage.setItem('step-up:analytics-layout', '{roto');
    expect(readChartLayout().order).toEqual(DEFAULT_ORDER);
  });
});

describe('ids from before the redesign', () => {
  it('map onto the new cards, in the order the user had', () => {
    localStorage.setItem('step-up:analytics-layout', JSON.stringify({
      order: ['debit-vs-credit', 'distribution', 'budgets', 'balance-by-category', 'income-vs-expenses', 'fixed-vs-variable'],
      hiddenIds: [],
    }));
    // "income-vs-expenses" came back in Índigo with the same id, so it keeps its place.
    // And, saved before 1.36.0, the Balance circle (that id) moves to the top.
    expect(readChartLayout().order).toEqual([
      'spend-by-category', 'by-method', 'budgets', 'income-vs-expenses', 'fixed-vs-variable', ...OPTIONAL_CHARTS,
    ]);
  });

  it('a merged card stays visible unless everything it replaced was hidden', () => {
    localStorage.setItem('step-up:analytics-layout', JSON.stringify({ order: [], hiddenIds: ['distribution'] }));
    expect(readChartLayout().hiddenIds).toEqual(OPTIONAL_CHARTS);
    localStorage.setItem('step-up:analytics-layout', JSON.stringify({ order: [], hiddenIds: ['distribution', 'balance-by-category', 'debit-vs-credit'], v: 2 }));
    expect(readChartLayout().hiddenIds).toEqual(['spend-by-category', 'by-method', ...OPTIONAL_CHARTS]);
  });
});

describe('the Balance circle (1.36.0)', () => {
  it('goes first and shown in a layout saved before it, once', () => {
    localStorage.setItem('step-up:analytics-layout', JSON.stringify({
      order: ['budgets', 'income-vs-expenses', 'spend-by-category', 'by-method'], hiddenIds: ['spend-by-category'],
    }));
    const d = readChartLayout();
    expect(d.order.slice(0, 3)).toEqual(['spend-by-category', 'budgets', 'income-vs-expenses']);
    expect(d.hiddenIds).not.toContain('spend-by-category');
    // Moved down and saved again: it stays where the user put it.
    saveChartLayout({ ...d, order: move(d.order, 'spend-by-category', 1) });
    expect(readChartLayout().order.slice(0, 2)).toEqual(['budgets', 'spend-by-category']);
  });
});

describe('folded cards', () => {
  it('survive a save and read, and ignore junk', () => {
    saveCollapsed(['budgets', 'by-method']);
    expect(readCollapsed()).toEqual(['budgets', 'by-method']);
    localStorage.setItem('analytics.collapsed', '{roto');
    expect(readCollapsed()).toEqual([]);
  });
});

describe('Índigo: optional, drawn and own charts', () => {
  it('the factory order starts with the Balance circle and hides the optional ones', () => {
    expect(readChartLayout()).toEqual(FACTORY_LAYOUT);
    expect(DEFAULT_ORDER.slice(0, 5)).toEqual(['spend-by-category', 'budgets', 'income-vs-expenses', 'fixed-vs-variable', 'by-method']);
  });

  it('an optional chart the user turned on stays on after a reload', () => {
    saveChartLayout({ order: DEFAULT_ORDER, hiddenIds: ['spend-trend'] });
    expect(readChartLayout().hiddenIds).toEqual(['spend-trend']);
  });

  it('an own chart goes second and survives a reload; a broken spec is dropped', () => {
    const made = addCustom(FACTORY_LAYOUT, { kind: 'line', series: ['expense'], group: 'day', count: 14, name: 'Diario' }, 5);
    expect(made.order[1]).toBe('custom-5');
    saveChartLayout({ ...made, specs: { ...made.specs, 'custom-9': { kind: 'pie' } as never } });
    const back = readChartLayout();
    expect(back.order[1]).toBe('custom-5');
    expect(back.specs?.['custom-5']).toEqual({ kind: 'line', series: ['expense'], group: 'day', count: 14, name: 'Diario' });
    expect(back.order).not.toContain('custom-9');
    expect(removeCustom(back, 'custom-5').order).not.toContain('custom-5');
  });

  it('"Orden original" restores the factory order and keeps own charts at the end', () => {
    const made = addCustom({ order: ['by-method', ...DEFAULT_ORDER.filter((x) => x !== 'by-method')], hiddenIds: [] }, { kind: 'bar', series: ['income'], group: 'month', count: 6 }, 1);
    const back = originalLayout(made);
    expect(back.order).toEqual([...DEFAULT_ORDER, 'custom-1']);
    expect(back.hiddenIds).toEqual(OPTIONAL_CHARTS);
  });

  it('dragging drops a chart at another position', () => {
    const order: ChartId[] = ['budgets', 'spend-by-category', 'by-method'];
    expect(moveTo(order, 'by-method', 0)).toEqual(['by-method', 'budgets', 'spend-by-category']);
  });

  it('moving among the shown ones leaves the others in place', () => {
    const order: ChartId[] = ['budgets', 'income-vs-expenses', 'fixed-vs-variable', 'spend-trend', 'by-method'];
    const shown = new Set<ChartId>(['budgets', 'fixed-vs-variable', 'by-method']);
    expect(reorderWithin(order, shown, 'by-method', 1)).toEqual(['budgets', 'income-vs-expenses', 'by-method', 'spend-trend', 'fixed-vs-variable']);
  });
});
