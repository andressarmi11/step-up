import { useT } from '@/i18n/language';
import { useRef, useState, type ReactNode } from 'react';
import {
  IconAdjustmentsHorizontal, IconArrowDown, IconArrowUp, IconCheck, IconEye, IconEyeOff, IconGripVertical, IconPlus, IconX,
} from '@tabler/icons-react';
import { Segmented } from '@/components/ui/Segmented';
import { useDialogo } from '@/components/ui/useDialogo';
import { fill } from '@/lib/dateLabels';
import {
  toggleHidden, originalLayout, reorderWithin, OPTIONAL_CHARTS,
  type BuiltinChartId, type ChartLayout, type ChartId,
} from './chartLayout';

type View = 'list' | 'compact' | 'gallery';

/**
 * Choosing which charts are shown and in what order (Índigo §5.3), in the
 * view the user prefers: Lista (rows with a drag handle, ↑ ↓ and the eye),
 * Compacta (cards with the name and the kind, same controls) or Galería
 * (thumbnails; a tap adds or removes). "+ Crear gráfico propio" and "Orden
 * original" are always there.
 *
 * Dragging is by the handle only, so it never fights the sheet's scroll or
 * the gesture that closes it; the arrows stay for keyboards and screen
 * readers, and the handle also answers ↑ ↓.
 */
export function ChartManager({ layout, titles, onChange, icon = false, ids, kinds, thumbs, onCreate }: {
  layout: ChartLayout;
  titles: Record<ChartId, string>;
  onChange: (d: ChartLayout) => void;
  /** Desktop (ANALISIS-DESKTOP.md): a 38px icon button in the header. It stays put while the sheet is open. */
  icon?: boolean;
  /** The charts this screen can show (desktop: its four cards); all of them when left out. */
  ids?: ChartId[];
  /** Compacta's second line: "Barras · Mes", "Formato fijo". */
  kinds?: Partial<Record<ChartId, string>>;
  /** Galería's thumbnails of the drawn charts. */
  thumbs?: (id: ChartId) => ReactNode;
  /** "+ Crear gráfico propio": closes this sheet and opens the wizard. */
  onCreate?: () => void;
}) {
  const t = useT();
  const [abierto, setAbierto] = useState(false);
  const [view, setView] = useState<View>('list');
  const dialogRef = useDialogo(() => setAbierto(false), abierto);
  const visible = new Set<ChartId>(ids ?? layout.order);
  const order = layout.order.filter((id) => visible.has(id));

  // The optional ones start hidden; only what the user hid counts.
  const hiddenCount = layout.hiddenIds.filter((id) => visible.has(id) && !OPTIONAL_CHARTS.includes(id as BuiltinChartId)).length;
  const hiddenLabel = hiddenCount > 0
    ? ` · ${hiddenCount} ${hiddenCount === 1 ? t('analytics.hidden') : t('analytics.hiddenPl')}`
    : '';
  const reorder = (id: ChartId, to: number) => onChange({ ...layout, order: reorderWithin(layout.order, visible, id, to) });
  const toggle = (id: ChartId) => onChange({ ...layout, hiddenIds: toggleHidden(layout.hiddenIds, id) });

  const opener = icon ? (
    <button
      type="button"
      onClick={() => setAbierto(true)}
      aria-label={`${t('analytics.organize')}${hiddenLabel}`}
      title={t('analytics.organizeTip')}
      className="row-hover"
      style={{
        position: 'relative', width: 38, height: 38, flex: 'none', display: 'grid', placeItems: 'center',
        borderRadius: 12, border: '1px solid var(--line)', background: 'var(--surface)',
        color: 'var(--text-muted)', cursor: 'pointer', padding: 0,
      }}
    >
      <IconAdjustmentsHorizontal size={18} stroke={1.9} aria-hidden />
      {hiddenCount > 0 && (
        <span
          aria-hidden
          className="figures"
          style={{
            position: 'absolute', top: -6, right: -6, minWidth: 18, height: 18, padding: '0 5px', boxSizing: 'border-box',
            borderRadius: 9, background: 'var(--q10)', color: 'var(--on-accent)', fontSize: 10, fontWeight: 700,
            display: 'grid', placeItems: 'center',
          }}
        >
          {hiddenCount}
        </span>
      )}
    </button>
  ) : (
    // Phone (Índigo §5): under the period selector, on the right.
    <button
      type="button"
      onClick={() => setAbierto(true)}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 2px', border: 'none', background: 'none',
        color: 'var(--q10-text)', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit',
      }}
    >
      <IconAdjustmentsHorizontal size={16} stroke={2} aria-hidden />
      {t('analytics.organize')}{hiddenLabel}
    </button>
  );

  return (<>
    {opener}
    {abierto && (
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('analytics.organize')}
        style={{
          position: 'fixed', inset: 0, background: 'color-mix(in srgb, black 40%, transparent)',
          display: 'flex', alignItems: 'flex-end', zIndex: 60,
        }}
        onClick={() => setAbierto(false)}
      >
        <div data-sheet
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%', maxWidth: 560, margin: '0 auto', background: 'var(--surface)', boxSizing: 'border-box',
            borderRadius: '28px 28px 0 0', padding: '10px 20px calc(var(--safe-bottom) + 20px)',
            maxHeight: '85vh', overflowY: 'auto', textAlign: 'left',
          }}
        >
          <div style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--handle)', margin: '0 auto 12px' }} />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 19, color: 'var(--text)' }}>{t('analytics.organize')}</span>
            <button
              type="button"
              onClick={() => setAbierto(false)}
              aria-label={t('action.close')}
              style={{
                width: 30, height: 30, borderRadius: 15, border: 'none', display: 'grid',
                placeItems: 'center', background: 'var(--surface-sunken)',
                color: 'var(--text-muted)', cursor: 'pointer', flex: 'none',
              }}
            >
              <IconX size={15} stroke={2} aria-hidden />
            </button>
          </div>
          <p style={{ margin: '2px 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
            {view === 'gallery' ? t('analytics.galleryNote') : t('analytics.organizeNote')}
          </p>
          <div style={{ marginBottom: 12 }}>
            <Segmented
              inset
              label={t('analytics.views')}
              value={view}
              onChange={setView}
              options={[
                { value: 'list', label: t('analytics.viewList') },
                { value: 'compact', label: t('analytics.viewCompact') },
                { value: 'gallery', label: t('analytics.viewGallery') },
              ]}
            />
          </div>

          {view === 'gallery' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {order.map((id) => {
                const on = !layout.hiddenIds.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={on}
                    aria-label={fill(t(on ? 'analytics.remove' : 'analytics.add'), { title: titles[id] ?? '' })}
                    onClick={() => toggle(id)}
                    style={{
                      position: 'relative', display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 16, cursor: 'pointer',
                      textAlign: 'left', fontFamily: 'inherit', color: 'var(--text)', minWidth: 0,
                      border: `1px solid ${on ? 'var(--q10)' : 'var(--line)'}`, background: on ? 'var(--q10-soft)' : 'var(--paper)',
                    }}
                  >
                    <span aria-hidden style={{ display: 'block', height: 62, overflow: 'hidden', pointerEvents: 'none' }}>
                      {thumbs?.(id) ?? <FixedThumb />}
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 600, paddingRight: 22 }}>{titles[id]}</span>
                    <span
                      aria-hidden
                      style={{
                        position: 'absolute', right: 8, bottom: 8, width: 22, height: 22, borderRadius: 11, display: 'grid', placeItems: 'center',
                        background: on ? 'var(--q10)' : 'var(--surface-sunken)', color: on ? 'var(--on-accent)' : 'var(--text-muted)',
                      }}
                    >
                      {on ? <IconCheck size={13} stroke={2.6} /> : <IconPlus size={13} stroke={2.6} />}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <Rows
              order={order}
              layout={layout}
              titles={titles}
              kinds={view === 'compact' ? kinds ?? {} : null}
              drag={!ids}
              onMove={reorder}
              onToggle={toggle}
            />
          )}

          {onCreate && (
            <button
              type="button"
              onClick={() => { setAbierto(false); onCreate(); }}
              style={{
                width: '100%', height: 46, marginTop: 14, borderRadius: 14, border: '1px dashed var(--line-strong)',
                background: 'none', color: 'var(--q10-text)', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              {t('analytics.createOwn')}
            </button>
          )}
          <button
            type="button"
            onClick={() => onChange(originalLayout(layout))}
            style={{
              width: '100%', height: 46, marginTop: 10,
              borderRadius: 14, border: '1px solid var(--line-strong)',
              background: 'none', color: 'var(--text-muted)',
              fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            {t('analytics.originalOrder')}
          </button>
        </div>
      </div>
    )}
  </>);
}

/** Lista and Compacta: the same controls, as rows or as small cards. */
function Rows({ order, layout, titles, kinds, drag, onMove, onToggle }: {
  order: ChartId[]; layout: ChartLayout; titles: Record<ChartId, string>;
  /** Compacta when set. */
  kinds: Partial<Record<ChartId, string>> | null;
  drag: boolean;
  onMove: (id: ChartId, to: number) => void;
  onToggle: (id: ChartId) => void;
}) {
  const t = useT();
  const compact = kinds !== null;
  const rowRefs = useRef(new Map<ChartId, HTMLLIElement>());
  const [dragging, setDragging] = useState<{ id: ChartId; startY: number; dy: number; step: number } | null>(null);
  const target = (d: NonNullable<typeof dragging>) => {
    const from = order.indexOf(d.id);
    return Math.max(0, Math.min(order.length - 1, from + Math.round(d.dy / d.step)));
  };

  return (
    <ul
      className={compact ? undefined : 'divided'}
      style={{
        listStyle: 'none', margin: 0, padding: 0, ...(compact
          ? { display: 'grid', gap: 8 }
          : { background: 'var(--paper)', borderRadius: 16, overflow: 'hidden' }),
      }}
    >
      {order.map((id, i) => {
        const hidden = layout.hiddenIds.includes(id);
        const isDragged = dragging?.id === id;
        return (
          <li
            key={id}
            ref={(el) => { if (el) rowRefs.current.set(id, el); else rowRefs.current.delete(id); }}
            data-testid="organize-row"
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: compact ? '10px 8px 10px 6px' : '8px 8px 8px 4px',
              opacity: hidden ? 0.45 : 1, position: 'relative',
              ...(compact ? { borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)' } : {}),
              ...(isDragged ? {
                transform: `translateY(${dragging.dy}px)`, zIndex: 2, background: 'var(--surface)',
                boxShadow: 'var(--shadow-3)', borderRadius: 12,
              } : {}),
            }}
          >
            {drag ? (
              <button
                type="button"
                aria-label={fill(t('analytics.drag'), { title: titles[id] ?? '' })}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const h = rowRefs.current.get(id)?.getBoundingClientRect().height ?? 52;
                  setDragging({ id, startY: e.clientY, dy: 0, step: h + (compact ? 8 : 0) });
                }}
                onPointerMove={(e) => {
                  if (dragging?.id === id) setDragging({ ...dragging, dy: e.clientY - dragging.startY });
                }}
                onPointerUp={() => {
                  if (dragging?.id !== id) return;
                  const to = target(dragging);
                  setDragging(null);
                  if (to !== i) onMove(id, to);
                }}
                onPointerCancel={() => setDragging(null)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); onMove(id, i - 1); }
                  if (e.key === 'ArrowDown' && i < order.length - 1) { e.preventDefault(); onMove(id, i + 1); }
                }}
                style={{
                  width: 30, height: 36, flex: 'none', display: 'grid', placeItems: 'center', border: 'none', background: 'none',
                  color: 'var(--text-faint)', cursor: isDragged ? 'grabbing' : 'grab', touchAction: 'none', padding: 0,
                }}
              >
                <IconGripVertical size={18} stroke={1.9} aria-hidden />
              </button>
            ) : <span style={{ width: 10 }} />}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 600, fontSize: 14, color: 'var(--text)' }}>{titles[id]}</span>
              {compact && kinds[id] && <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{kinds[id]}</span>}
            </span>

            <IconBtn
              label={`${t('analytics.moveUp')} ${titles[id]}`}
              disabled={i === 0}
              onClick={() => onMove(id, i - 1)}
            >
              <IconArrowUp size={17} stroke={2} />
            </IconBtn>
            <IconBtn
              label={`${t('analytics.moveDown')} ${titles[id]}`}
              disabled={i === order.length - 1}
              onClick={() => onMove(id, i + 1)}
            >
              <IconArrowDown size={17} stroke={2} />
            </IconBtn>
            <IconBtn
              label={`${hidden ? t('analytics.show') : t('analytics.hide')} ${titles[id]}`}
              onClick={() => onToggle(id)}
            >
              {hidden
                ? <IconEyeOff size={17} stroke={1.9} color="var(--text-faint)" />
                : <IconEye size={17} stroke={1.9} />}
            </IconBtn>
          </li>
        );
      })}
    </ul>
  );
}

/** Galería's thumbnail for a fixed-format card: a split bar and two lines. */
function FixedThumb() {
  return (
    <span style={{ display: 'grid', gap: 6, paddingTop: 8 }}>
      <span style={{ display: 'flex', gap: 3, height: 8 }}>
        <span style={{ flex: 5, borderRadius: 4, background: 'var(--q10)' }} />
        <span style={{ flex: 3, borderRadius: 4, background: 'var(--q25)' }} />
        <span style={{ flex: 2, borderRadius: 4, background: 'var(--positive)' }} />
      </span>
      <span style={{ height: 6, width: '80%', borderRadius: 3, background: 'var(--line-strong)' }} />
      <span style={{ height: 6, width: '55%', borderRadius: 3, background: 'var(--line)' }} />
    </span>
  );
}

function IconBtn({ label, onClick, disabled, children }: {
  label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      style={{
        width: 36, height: 36, flex: 'none', display: 'grid', placeItems: 'center',
        borderRadius: 10, border: '1px solid var(--line)',
        background: 'var(--surface)',
        color: disabled ? 'var(--line-strong)' : 'var(--text-muted)',
        cursor: disabled ? 'default' : 'pointer',
      }}
    >
      {children}
    </button>
  );
}
