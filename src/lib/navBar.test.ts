import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPreset, clampOpacity, NAV_BAR_DEFAULT, navBarVars, presetOf, readNavBar, saveNavBar } from './navBar';

describe('navBarVars (BARRA.md)', () => {
  it('100: solid, no backdrop-filter', () => {
    const v = navBarVars({ opacity: 100, fabGlass: false });
    expect(v['--nav-bg']).toBe('var(--surface)');
    expect(v['--nav-filter']).toBe('none');
    expect(v['--nav-border']).toBe('var(--line-strong)');
  });

  it('88: translucent, blur 20', () => {
    const v = navBarVars({ opacity: 88, fabGlass: false });
    expect(v['--nav-bg']).toBe('color-mix(in srgb, var(--surface) 88%, transparent)');
    expect(v['--nav-filter']).toBe('blur(20px) saturate(140%)');
    expect(v['--nav-active']).toBe('color-mix(in srgb, var(--line-strong) 88%, transparent)');
  });

  it('30: Cristal iPhone — light gradient, short blur, white edge, lens on the active tab', () => {
    const v = navBarVars({ opacity: 30, fabGlass: false });
    expect(v['--nav-bg']).toBe('linear-gradient(180deg, color-mix(in srgb, var(--surface) 48%, transparent), color-mix(in srgb, var(--surface) 30%, transparent))');
    expect(v['--nav-filter']).toBe('blur(22px) saturate(190%)');
    expect(v['--nav-border']).toBe('var(--nav-glass-border)');
    expect(v['--nav-shadow']).toContain('inset 0 1px 1px var(--nav-glass-highlight)');
    expect(v['--nav-active']).toBe('var(--glass-lens)');
    expect(v['--nav-active-ink']).toBe('var(--q10)');
    // Idle tabs over whatever shows through get the darker ink.
    expect(v['--nav-ink']).toBe('var(--text-2)');
  });

  it('by default the bar is Cristal iPhone with the + in glass too', () => {
    expect(NAV_BAR_DEFAULT).toEqual({ opacity: 50, fabGlass: true });
    expect(presetOf(NAV_BAR_DEFAULT.opacity)).toBe('glass');
  });

  it('with prefers-reduced-transparency it is solid whatever was chosen', () => {
    const v = navBarVars({ opacity: 30, fabGlass: true }, { reducedTransparency: true });
    expect(v['--nav-filter']).toBe('none');
    expect(v['--nav-bg']).toBe('var(--surface)');
    expect(v['--fab-bg']).toBe('var(--action)');
  });

  it('the + takes the glass only when asked and the bar is not solid', () => {
    expect(navBarVars({ opacity: 30, fabGlass: true })['--fab-color']).toBe('var(--q10)');
    expect(navBarVars({ opacity: 30, fabGlass: false })['--fab-bg']).toBe('var(--action)');
    expect(navBarVars({ opacity: 100, fabGlass: true })['--fab-bg']).toBe('var(--action)');
  });
});

describe('presets and the slider', () => {
  it('a shortcut sets the opacity; Glass turns the + on, Solid off, Translucent keeps it', () => {
    expect(applyPreset({ opacity: 70, fabGlass: false }, 'glass')).toEqual({ opacity: 50, fabGlass: true });
    expect(applyPreset({ opacity: 30, fabGlass: true }, 'solid')).toEqual({ opacity: 100, fabGlass: false });
    expect(applyPreset({ opacity: 30, fabGlass: true }, 'translucent')).toEqual({ opacity: 88, fabGlass: true });
  });

  it('a value between shortcuts selects none', () => {
    expect(presetOf(88)).toBe('translucent');
    expect(presetOf(63)).toBeNull();
  });

  it('the slider stays within 15–100', () => {
    expect(clampOpacity(3)).toBe(15);
    expect(clampOpacity(140)).toBe(100);
    expect(clampOpacity(Number.NaN)).toBe(50);
  });
});

describe('persistence', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    });
    vi.stubGlobal('window', { dispatchEvent: () => true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('defaults to Cristal iPhone, 30 %, the + in glass', () => {
    expect(readNavBar()).toEqual(NAV_BAR_DEFAULT);
  });

  it('saves and reads back, cleaning bad values', () => {
    saveNavBar({ opacity: 40, fabGlass: true });
    expect(readNavBar()).toEqual({ opacity: 40, fabGlass: true });
    store.set('stepup.navBar', '{"opacity":"x"}');
    expect(readNavBar()).toEqual({ opacity: 50, fabGlass: false });
  });
});

describe('looks (rediseño minimalista)', () => {
  it('Tarjeta fills the active tab with the action colour', () => {
    const v = navBarVars({ opacity: 100, fabGlass: false }, { look: 'a' });
    expect(v['--nav-active']).toBe('var(--action)');
    expect(v['--nav-active-ink']).toBe('var(--on-action)');
    expect(v['--fab-bg']).toBe('var(--action)');
  });
  it('Al aire keeps the quiet grey tab', () => {
    const v = navBarVars({ opacity: 100, fabGlass: false }, { look: 'b' });
    expect(v['--nav-active']).toBe('var(--line-strong)');
  });
  it('Grafito is a dark pill with a white active tab, even as glass', () => {
    const v = navBarVars({ opacity: 50, fabGlass: true }, { look: 'c' });
    expect(v['--nav-bg']).toContain('--nav-graphite');
    expect(v['--nav-active']).toBe('var(--nav-graphite-active)');
    expect(v['--fab-bg']).toBe('var(--action)');
  });
});

describe('the style stays as chosen (Root, 2026-12-11)', () => {
  it('modeOf and opacityInMode keep the slider inside the style', async () => {
    const { modeOf, opacityInMode } = await import('./navBar');
    expect(modeOf(100)).toBe('solid');
    expect(modeOf(88)).toBe('translucent');
    expect(modeOf(56)).toBe('translucent');
    expect(modeOf(55)).toBe('glass');
    expect(opacityInMode(30, 'translucent')).toBe(56);
    expect(opacityInMode(99, 'glass')).toBe(55);
    expect(opacityInMode(40, 'glass')).toBe(40);
  });
});
