/**
 * Step up AI on the phone (Índigo §6): a see-through ✦ bubble that floats
 * over Análisis only. It can be dragged anywhere (finger or mouse) and a
 * short tap opens the chat. Everything happens inside the chat: "Crear
 * este plan" creates the plan right there and the chat answers with a
 * "Plan creado" card. "‹ Análisis" closes it. Still no AI model: the
 * answers are rules over the user's own data, on the device.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { savePlan } from '@/data/local/savingsPlans';
import { useLanguage } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';
import { money } from '../text';
import { ViewportOverlay } from '../HelpMeSaveScreen';
import { usePlanDraft } from '../usePlanDraft';
import { AssistantChat, AssistantHeader, type UsePlan } from './AssistantChat';
import { useAssistant, useAssistantEnabled } from './useAssistant';

const SIZE = 54;
/** Where it was left, from the bottom-right corner, on this device. */
const POS_KEY = 'analytics.aiBubble';
/** Over the + with some room: the bar is 62px plus its margin. */
const DEFAULT_POS = { right: 12, bottom: 104 };
/** Past this many pixels a press is a drag, not a tap. */
const DRAG_SLOP = 6;
/** Root (2026-10-19): it rests against a side, never over or behind the bar. */
const EDGE = 12;
/** The bottom bar (62px) plus its margin: the bubble never goes lower. */
const MIN_BOTTOM = 96;
/** Room for the status bar and the screen title. */
const MIN_TOP = 64;

type Pos = { right: number; bottom: number };

function readPos(): Pos {
  try {
    const p = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') as Partial<Pos> | null;
    if (p && typeof p.right === 'number' && typeof p.bottom === 'number') return { right: p.right, bottom: p.bottom };
  } catch { /* blocked or corrupt: the default */ }
  return DEFAULT_POS;
}

function clamp(p: Pos): Pos {
  const maxR = Math.max(EDGE, window.innerWidth - SIZE - EDGE);
  const maxB = Math.max(MIN_BOTTOM, window.innerHeight - SIZE - MIN_TOP);
  return { right: Math.min(maxR, Math.max(EDGE, p.right)), bottom: Math.min(maxB, Math.max(MIN_BOTTOM, p.bottom)) };
}

/** Let go: it slides to the closest side, at the height it was left. */
function snap(p: Pos): Pos {
  const centre = window.innerWidth - p.right - SIZE / 2;
  const right = centre < window.innerWidth / 2 ? window.innerWidth - SIZE - EDGE : EDGE;
  return clamp({ right, bottom: p.bottom });
}

export function AssistantBubble({ hidden = false }: { hidden?: boolean }) {
  const { t } = useLanguage();
  const on = useAssistantEnabled() === true;
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Pos>(() => snap(readPos()));
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; start: Pos; moved: boolean } | null>(null);

  // A smaller screen (rotation) never leaves it out of reach.
  useEffect(() => {
    const fit = () => setPos((p) => snap(p));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  if (!on) return null;
  if (open) return <BubbleChat onClose={() => setOpen(false)} />;
  if (hidden) return null;

  return (
    <button
      type="button"
      aria-label={t('ai.bubble')}
      data-testid="ai-bubble"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, start: pos, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < DRAG_SLOP) return;
        d.moved = true;
        setDragging(true);
        setPos(clamp({ right: d.start.right - dx, bottom: d.start.bottom - dy }));
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        if (d.moved) {
          const rest = snap(pos);
          setDragging(false);
          setPos(rest);
          try { localStorage.setItem(POS_KEY, JSON.stringify(rest)); } catch { /* per-device nicety */ }
        } else {
          setOpen(true);
        }
      }}
      onPointerCancel={() => { drag.current = null; setDragging(false); setPos((p) => snap(p)); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true); } }}
      style={{
        position: 'fixed', right: pos.right, bottom: pos.bottom, zIndex: 40, width: SIZE, height: SIZE, borderRadius: SIZE / 2,
        display: 'grid', placeItems: 'center', padding: 0, cursor: 'grab', touchAction: 'none', opacity: 0.85,
        border: '1px solid var(--line-strong)', color: 'var(--q10-text)',
        background: 'color-mix(in srgb, var(--surface) 55%, transparent)',
        backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', boxShadow: 'var(--shadow-3)',
        transition: dragging ? 'none' : 'right 0.22s ease-out, bottom 0.22s ease-out',
      }}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3l1.9 5.1l5.1 1.9l-5.1 1.9l-1.9 5.1l-1.9 -5.1l-5.1 -1.9l5.1 -1.9z M19 15l.8 2.2l2.2 .8l-2.2 .8l-.8 2.2l-.8 -2.2l-2.2 -.8l2.2 -.8z" />
      </svg>
    </button>
  );
}

/** The chat, full screen. "Crear este plan" loads the card into a plan and saves it here. */
function BubbleChat({ onClose }: { onClose: () => void }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const d = usePlanDraft();
  const a = useAssistant(d.locked);
  // applyPreset sets state; the plan is saved on the next render, once the draft carries it.
  const [pending, setPending] = useState(false);
  const usePlan: UsePlan = (p) => {
    d.applyPreset(p);
    setPending(true);
  };

  const { draft, perMonth, loading, plan } = d;
  useEffect(() => {
    if (!pending || loading) return;
    setPending(false);
    if (plan.total <= 0) {
      void a.note({ text: t('ai.nothingToCut') });
      return;
    }
    void (async () => {
      const saved = await savePlan(draft);
      await a.note({
        text: fill(t('ai.planCreatedText'), {
          amount: money(perMonth), start: shortDay(saved.startDate), end: shortDay(saved.endDate),
        }),
        created: { perMonth },
      });
    })();
  }, [pending, loading, plan.total, draft, perMonth, a, t]);

  return (
    <ViewportOverlay label={t('ai.name')}>
      <div style={{ display: 'flex', alignItems: 'center', height: 44, flex: 'none' }}>
        <button
          type="button"
          onClick={onClose}
          style={{ display: 'flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', fontWeight: 500, cursor: 'pointer', padding: 0 }}
        >
          <span aria-hidden style={{ fontSize: 'var(--fs-22)', lineHeight: 1 }}>‹</span>{t('save.backAnalysis')}
        </button>
      </div>
      <div style={{ flex: 'none', padding: '6px 0 4px' }}><AssistantHeader /></div>
      <AssistantChat a={a} desktop={false} onUsePlan={usePlan} creates onViewBudgets={() => navigate('/ajustes/presupuestos')} />
    </ViewportOverlay>
  );
}
