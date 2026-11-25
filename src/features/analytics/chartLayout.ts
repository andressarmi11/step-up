import { cleanSpec, type ChartSpec } from './chartSpec';

/**
 * Which charts show up in Analytics, and in what order.
 *
 * Lives in localStorage and not in Settings — which does sync — for the
 * same reason as the language: it's a preference about how you LOOK AT
 * the app on this device, not data about your money. On a tablet you
 * might want a different order than on the phone.
 *
 * Keys are saved by id and not by index: adding a new chart in the
 * future doesn't scramble what the user already arranged, and an id that
 * no longer exists is simply ignored on read.
 */
/** The cards that come with the app; one the user creates is `custom-<n>`. */
export type BuiltinChartId =
  | 'spend-by-category'
  | 'budgets'
  | 'fixed-vs-variable'
  | 'by-method'
  | 'income-vs-expenses'
  | 'spend-trend'
  | 'daily-spend'
  | 'savings-accumulated'
  | 'top-merchants';
export type ChartId = BuiltinChartId | `custom-${string}`;

export interface Chart {
  id: ChartId;
  title: string;
}

/**
 * The factory order (Índigo §5, and since 1.36.0 the Balance circle first):
 * Balance (id 'spend-by-category', it took that card's place), Presupuestos,
 * Ingresos vs. gastos, Fijos vs. variables, Por método de pago. The last
 * three exist but start hidden; they're added from the Galería.
 */
export const DEFAULT_ORDER: BuiltinChartId[] = [
  'spend-by-category',
  'budgets',
  'income-vs-expenses',
  'fixed-vs-variable',
  'by-method',
  'spend-trend',
  'daily-spend',
  'savings-accumulated',
  'top-merchants',
];
export const OPTIONAL_CHARTS: BuiltinChartId[] = ['spend-trend', 'daily-spend', 'savings-accumulated', 'top-merchants'];

/** The cards drawn from the money series (with a pencil); the rest have a fixed format. */
export const SERIES_CHARTS: BuiltinChartId[] = ['income-vs-expenses', 'spend-trend', 'daily-spend', 'savings-accumulated'];

export function isCustom(id: ChartId): id is `custom-${string}` {
  return id.startsWith('custom-');
}

/**
 * Ids from before the redesign, and what they turned into. null = gone.
 * Read once so nobody's arrangement is lost; the next save stores new ids.
 * "income-vs-expenses" left in 1.x and came back in Índigo with that id.
 */
const RENAMED: Record<string, ChartId | null> = {
  'balance-by-category': 'spend-by-category',
  'distribution': 'spend-by-category',
  'debit-vs-credit': 'by-method',
};

function upgrade(ids: readonly string[], custom: ReadonlySet<string> = new Set()): ChartId[] {
  const known = new Set<string>(DEFAULT_ORDER);
  const out: ChartId[] = [];
  for (const raw of ids) {
    const id = raw in RENAMED ? RENAMED[raw] : raw;
    if (id && (known.has(id) || custom.has(id)) && !out.includes(id as ChartId)) out.push(id as ChartId);
  }
  return out;
}

const STORAGE_KEY = 'step-up:analytics-layout';
/** The key this used to be saved under. Read once, so nobody's arrangement
 *  disappears because the key got renamed; the next save moves it over. */
const LEGACY_STORAGE_KEY = 'step-up:analisis-disposicion';

export interface ChartLayout {
  order: ChartId[];
  hiddenIds: ChartId[];
  /** How a series chart is drawn when the user changed it, and every chart they made. */
  specs?: Partial<Record<ChartId, ChartSpec>>;
  /** Saved by 1.36.0 or later. Older ones get the Balance circle moved to the top, once. */
  v?: number;
}

/** 2: the Balance circle (1.36.0) goes first and shown, once, in a layout saved before it. */
export const LAYOUT_VERSION = 2;

export const FACTORY_LAYOUT: ChartLayout = { order: DEFAULT_ORDER, hiddenIds: OPTIONAL_CHARTS, specs: {}, v: LAYOUT_VERSION };

/**
 * Reads what's saved and RECONCILES it with the charts that exist today:
 * discards unknown ids and appends at the end the ones that showed up
 * after the user saved. Without this, adding a new chart would leave it
 * invisible to anyone who had ever touched the order.
 */
export function readChartLayout(): ChartLayout {
  let stored: Partial<ChartLayout> | null = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) stored = JSON.parse(raw) as Partial<ChartLayout>;
  } catch { /* storage blocked or corrupt JSON: fall back to the factory one */ }
  if (!stored) return FACTORY_LAYOUT;

  const specs: Partial<Record<ChartId, ChartSpec>> = {};
  for (const [id, spec] of Object.entries(stored.specs ?? {})) {
    const clean = cleanSpec(spec);
    if (clean && (isCustom(id as ChartId) || SERIES_CHARTS.includes(id as BuiltinChartId))) specs[id as ChartId] = clean;
  }
  const custom = new Set(Object.keys(specs).filter((id) => isCustom(id as ChartId)));
  const order = upgrade(stored.order ?? [], custom);
  // One that came after the save goes at the end (an optional one,
  // hidden), so a new chart never stays invisible and the user's own
  // arrangement stays on top.
  const added: ChartId[] = [];
  for (const id of DEFAULT_ORDER) {
    if (order.includes(id)) continue;
    order.push(id);
    if (OPTIONAL_CHARTS.includes(id)) added.push(id);
  }
  // A merged card stays hidden only if everything it replaced was hidden:
  // hiding the donut alone must not take the category list away.
  const hiddenRaw = stored.hiddenIds ?? [];
  const hiddenIds = upgrade(hiddenRaw, custom).filter((id) => {
    const sources = Object.entries(RENAMED).filter(([, to]) => to === id).map(([from]) => from);
    const fromOld = hiddenRaw.filter((h) => sources.includes(h));
    return fromOld.length === 0 || fromOld.length === sources.length;
  });
  let hidden = [...hiddenIds, ...added];
  if ((stored.v ?? 1) < LAYOUT_VERSION) {
    // The Balance circle replaced the balance card that always sat on top:
    // it starts there, shown, even for whoever had moved or hidden the old card.
    order.splice(order.indexOf('spend-by-category'), 1);
    order.unshift('spend-by-category');
    hidden = hidden.filter((id) => id !== 'spend-by-category');
  }
  return { order, hiddenIds: hidden, specs, v: LAYOUT_VERSION };
}

export function saveChartLayout(d: ChartLayout): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...d, v: LAYOUT_VERSION })); } catch { /* no-op */ }
}

/** Moves a chart one position up or down. The edges don't move. */
export function move(order: ChartId[], id: ChartId, delta: -1 | 1): ChartId[] {
  const i = order.indexOf(id);
  const target = i + delta;
  if (i === -1 || target < 0 || target >= order.length) return order;
  const copy = [...order];
  [copy[i], copy[target]] = [copy[target]!, copy[i]!];
  return copy;
}

export function toggleHidden(hiddenIds: ChartId[], id: ChartId): ChartId[] {
  return hiddenIds.includes(id) ? hiddenIds.filter((o) => o !== id) : [...hiddenIds, id];
}

/** Folded cards (§9c), next to the layout: same device-only reasoning. */
const COLLAPSED_KEY = 'analytics.collapsed';

export function readCollapsed(): ChartId[] {
  try {
    const raw = localStorage.getItem(COLLAPSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const ids = parsed.filter((x): x is string => typeof x === 'string');
    return upgrade(ids, new Set(ids.filter((x) => x.startsWith('custom-'))));
  } catch {
    return [];
  }
}

export function saveCollapsed(ids: ChartId[]): void {
  try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(ids)); } catch { /* no-op */ }
}

/** Drops a chart at another position (dragging by its handle). */
export function moveTo(order: ChartId[], id: ChartId, index: number): ChartId[] {
  const rest = order.filter((o) => o !== id);
  if (rest.length === order.length) return order;
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id);
  return rest;
}

/** A chart of one's own (E3) goes in second place, shown. */
export function addCustom(layout: ChartLayout, spec: ChartSpec, now = Date.now()): ChartLayout {
  let n = now;
  while (layout.order.includes(`custom-${n}`)) n++;
  const id: ChartId = `custom-${n}`;
  const order = [...layout.order];
  order.splice(Math.min(1, order.length), 0, id);
  return { ...layout, order, specs: { ...layout.specs, [id]: spec } };
}

/** "Eliminar gráfico": only one's own. */
export function removeCustom(layout: ChartLayout, id: ChartId): ChartLayout {
  if (!isCustom(id)) return layout;
  const specs = { ...layout.specs };
  delete specs[id];
  return { order: layout.order.filter((o) => o !== id), hiddenIds: layout.hiddenIds.filter((o) => o !== id), specs };
}

/** "Orden original": the factory order, the optional ones hidden; one's own charts stay, at the end. */
export function originalLayout(layout: ChartLayout): ChartLayout {
  const custom = layout.order.filter(isCustom);
  return { order: [...DEFAULT_ORDER, ...custom], hiddenIds: [...OPTIONAL_CHARTS], specs: layout.specs ?? {}, v: LAYOUT_VERSION };
}

/**
 * Moves a chart among the ones a screen shows, leaving the rest where they
 * are: desktop lists four cards, and swapping with one it doesn't show
 * would look like nothing happened.
 */
export function reorderWithin(order: ChartId[], visible: ReadonlySet<ChartId>, id: ChartId, toIndex: number): ChartId[] {
  const moved = moveTo(order.filter((o) => visible.has(o)), id, toIndex);
  let k = 0;
  return order.map((o) => (visible.has(o) ? moved[k++]! : o));
}
