import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { plansFor } from '@/domain/savings/chat/context';
import { planCards, type PlanCardData } from '@/domain/savings/chat/planCards';
import type { SavingsIntensity } from '@/domain/types';
import { useLanguage } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { money, short } from '../text';
import { intensityName, monthsText } from './answers';
import type { AssistantState } from './useAssistant';
import type { AssistantMessage } from '@/data/db';

const CHIPS: TextKey[] = ['ai.chip1', 'ai.chip2', 'ai.chip3', 'ai.chip4', 'ai.chip5', 'ai.chip6'];
const sparkle = 'M12 3l1.9 5.1l5.1 1.9l-5.1 1.9l-1.9 5.1l-1.9 -5.1l-5.1 -1.9l5.1 -1.9z M19 15l.8 2.2l2.2 .8l-2.2 .8l-.8 2.2l-.8 -2.2l-2.2 -.8l2.2 -.8z';

/** `target`: a monthly amount's cuts ("500 mil al mes" minus what's put aside). */
export type UsePlan = (p: { intensity: SavingsIntensity; goal: number | null; months: number | null; exclude?: string[]; target?: number }) => void;

export function AiIcon({ size = 40 }: { size?: number }) {
  return (
    <span aria-hidden style={{
      width: size, height: size, borderRadius: '50%', flex: 'none', display: 'grid', placeItems: 'center',
      // Esencial: a round avatar in the logo's two colors, like a Messages contact.
      background: 'linear-gradient(135deg, var(--q10), var(--q25))', color: 'var(--on-accent)',
    }}>
      <svg width={Math.round(size * 0.5)} height={Math.round(size * 0.5)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={sparkle} />
      </svg>
    </span>
  );
}

/** Icon, name and subtitle; ✕ on desktop. */
export function AssistantHeader({ onClose }: { onClose?: () => void }) {
  const { t } = useLanguage();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <AiIcon />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 700, fontSize: 'var(--fs-22)', letterSpacing: '-0.01em' }}>{t('ai.name')}</span>
        <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('ai.sub')}</span>
      </span>
      {onClose && (
        <button type="button" onClick={onClose} aria-label={t('ai.close')} style={{
          width: 36, height: 36, borderRadius: 999, border: 'none', background: 'var(--surface-sunken)', color: 'var(--text)', fontSize: 'var(--fs-17)', cursor: 'pointer',
        }}>✕</button>
      )}
    </div>
  );
}

/**
 * Step up AI's chat (AHORRO-AI.md): the welcome, the conversation with its
 * plan cards, and at the bottom the suggested questions and the input.
 * Phone: chips scroll sideways, 48 px input. Desktop panel: chips wrap,
 * 46 px input.
 */
export function AssistantChat({ a, desktop, onUsePlan, creates = false, onViewBudgets }: {
  a: AssistantState; desktop: boolean; onUsePlan: UsePlan;
  /** The bubble's chat (Índigo §6): the cards say "Crear este plan" and create it right there. */
  creates?: boolean;
  /** "Ver presupuestos" on the "Plan creado" card. */
  onViewBudgets?: () => void;
}) {
  const { t } = useLanguage();
  const [input, setInput] = useState('');
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [a.messages.length, a.busy]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || a.busy || !a.ready) return;
    void a.send(input);
    setInput('');
  };

  const welcome = a.displayName ? fill(t('ai.welcome'), { name: a.displayName }) : t('ai.welcomeNoName');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div
        ref={logRef}
        role="log"
        aria-label={t('ai.messages')}
        aria-live="polite"
        data-testid="ai-log"
        className="noscroll"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, padding: desktop ? '18px 22px' : '14px 0' }}
      >
        <Bubble from="ai" text={welcome} testId="ai-welcome" />
        {a.messages.map((m) => <MessageView key={m.id} m={m} a={a} onUsePlan={onUsePlan} creates={creates} onViewBudgets={onViewBudgets} />)}
        {a.busy && <Typing />}
        {a.askCloud && !a.busy && <CloudConsent onAnswer={(on) => void a.setCloud(on)} />}
        {a.messages.length > 0 && !a.busy && (
          <button type="button" onClick={() => void confirmAction({
            tone: 'neg', title: t('cf.clearChatTitle'), body: t('cf.clearChatBody'), confirmLabel: t('ai.clear'),
          }).then((ok) => { if (ok) void a.clear(); })} style={{ alignSelf: 'center', border: 'none', background: 'none', color: 'var(--text-faint)', fontSize: 'var(--fs-12)', cursor: 'pointer', padding: 6 }}>
            {t('ai.clear')}
          </button>
        )}
      </div>
      <div style={{ padding: desktop ? '12px 22px 18px' : '10px 0 0', borderTop: desktop ? '1px solid var(--line)' : 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div role="group" aria-label={t('ai.suggestions')} className="noscroll" style={{
          display: 'flex', gap: 8, flexWrap: desktop ? 'wrap' : 'nowrap', overflowX: desktop ? 'visible' : 'auto',
          margin: desktop ? 0 : '0 -20px', padding: desktop ? 0 : '0 20px',
        }}>
          {CHIPS.map((k) => (
            <button key={k} type="button" disabled={a.busy || !a.ready} onClick={() => void a.send(t(k))} style={{
              flex: 'none', height: 34, padding: '0 13px', borderRadius: 999, border: 'none', background: 'var(--surface-sunken)',
              color: 'var(--text)', fontSize: 'var(--fs-13)', fontWeight: 500, cursor: 'pointer', whiteSpace: 'nowrap',
            }}>{t(k)}</button>
          ))}
        </div>
        {/* Esencial: one pill, like Mensajes, with the round send button inside it. */}
        <form onSubmit={submit} style={{
          display: 'flex', gap: 8, alignItems: 'center', height: desktop ? 46 : 48, padding: '0 6px 0 0',
          borderRadius: desktop ? 999 : 20, border: '1px solid var(--line-strong)', background: 'var(--surface)',
        }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('ai.placeholder')}
            aria-label={t('ai.placeholder')}
            maxLength={500}
            enterKeyHint="send"
            style={{
              flex: 1, minWidth: 0, height: '100%', borderRadius: desktop ? 999 : 20, border: 'none',
              background: 'transparent', color: 'var(--text)', fontSize: 'var(--fs-17)', padding: '0 0 0 18px', outline: 'none',
            }}
          />
          <button type="submit" aria-label={t('ai.send')} disabled={!input.trim() || a.busy || !a.ready} style={{
            width: 36, height: 36, borderRadius: 999, border: 'none', flex: 'none', cursor: 'pointer',
            background: input.trim() ? 'var(--action)' : 'var(--surface-sunken)', color: input.trim() ? 'var(--on-action)' : 'var(--text-faint)',
            display: 'grid', placeItems: 'center',
          }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 19V5 M5 12l7 -7l7 7" />
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
}

/** **Negrita** from the model's answers; everything else stays plain text. */
function withBold(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <b key={i}>{part.slice(2, -2)}</b> : part);
}

/**
 * "Un Step up AI más listo" (plan §1, mockup 3): asked once, in the chat,
 * to signed-in users. "Acepto" records the consent (AI_CONSENT); the summary only goes
 * out after it. "Ahora no" keeps the rules; Ajustes › Step up AI changes it.
 */
function CloudConsent({ onAnswer }: { onAnswer: (on: boolean) => void }) {
  const { t } = useLanguage();
  const [more, setMore] = useState(false);
  const points: TextKey[] = ['ai.cloudPoint1', 'ai.cloudPoint2', 'ai.cloudPoint3', 'ai.cloudPoint4'];
  return (
    <section aria-label={t('ai.cloudTitle')} data-testid="ai-cloud-consent" style={{
      background: 'var(--surface)', border: '1.5px solid var(--q10)', borderRadius: 20, padding: 16, display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <div style={{ fontWeight: 700, fontSize: 'var(--fs-17)' }}>{t('ai.cloudTitle')}</div>
      <div style={{ fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.45 }}>{t('ai.cloudBody')}</div>
      {/* Short first; the four points open in place (design review 2026-11-10).
          What stays in sight says how to turn it off and links the policy (audit LG-1). */}
      <div style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
        {t('ai.cloudOff')}{' '}
        <a href={`${import.meta.env.BASE_URL}legal/privacidad`} target="_blank" rel="noreferrer" style={{ color: 'var(--q10-text)', fontWeight: 600 }}>{t('ai.cloudPolicy')}</a>
      </div>
      {more && (
        <ul id="ai-cloud-points" style={{ margin: 0, paddingLeft: 18, fontSize: 'var(--fs-13)', lineHeight: 1.45, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {points.map((k) => <li key={k}>{t(k)}</li>)}
        </ul>
      )}
      <button type="button" aria-expanded={more} aria-controls="ai-cloud-points" onClick={() => setMore((v) => !v)} style={{
        alignSelf: 'flex-start', minHeight: 44, padding: 0, border: 'none', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer',
      }}>{t(more ? 'action.showLess' : 'ai.cloudMore')}</button>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button type="button" onClick={() => onAnswer(false)} style={{
          flex: 1, height: 44, borderRadius: 999, border: '1px solid var(--line-strong)', background: 'var(--surface-sunken)', color: 'var(--text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer',
        }}>{t('ai.cloudNo')}</button>
        <button type="button" onClick={() => onAnswer(true)} style={{
          flex: 1.4, height: 44, borderRadius: 999, border: 'none', background: 'var(--action)', color: 'var(--on-action)', fontWeight: 700, fontSize: 'var(--fs-15)', cursor: 'pointer',
        }}>{t('ai.cloudYes')}</button>
      </div>
    </section>
  );
}

function Bubble({ from, text, testId, llm }: { from: 'user' | 'ai'; text: string; testId?: string; llm?: boolean }) {
  const user = from === 'user';
  return (
    <div data-testid={testId ?? (user ? 'ai-user' : 'ai-reply')} style={{
      // Esencial: Mensajes-style bubbles, blue for you, a plain card for the AI.
      alignSelf: user ? 'flex-end' : 'flex-start', maxWidth: '86%', padding: '10px 14px', fontSize: 'var(--fs-15)', lineHeight: 1.42,
      borderRadius: 20, whiteSpace: 'pre-wrap',
      background: user ? 'var(--q10)' : 'var(--surface)', color: user ? 'var(--on-accent)' : 'var(--text)',
      border: 'none',
    }}>
      {llm ? withBold(text) : text}
    </div>
  );
}

function Typing() {
  const { t } = useLanguage();
  return (
    <div role="status" aria-label={t('ai.typing')} style={{
      alignSelf: 'flex-start', display: 'flex', gap: 5, padding: '14px 16px', borderRadius: 20,
      background: 'var(--surface)',
    }}>
      {[0, 1, 2].map((i) => (
        <span key={i} aria-hidden style={{
          width: 7, height: 7, borderRadius: 4, background: 'var(--text-faint)',
          animation: `aiDot 1s ${i * 0.15}s infinite ease-in-out`,
        }} />
      ))}
      <style>{'@keyframes aiDot{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}'}</style>
    </div>
  );
}

function LlmFooter() {
  const { t } = useLanguage();
  return <div style={{ alignSelf: 'flex-start', fontSize: 'var(--fs-12)', color: 'var(--text-faint)', marginTop: -4, paddingLeft: 6 }}>{t('ai.llmFooter')}</div>;
}

function MessageView({ m, a, onUsePlan, creates, onViewBudgets }: {
  m: AssistantMessage; a: AssistantState; onUsePlan: UsePlan; creates: boolean; onViewBudgets?: () => void;
}) {
  const { t } = useLanguage();
  if (m.created) {
    return (
      <section aria-label={t('ai.planCreated')} data-testid="ai-plan-created" style={{
        alignSelf: 'flex-start', maxWidth: '86%', background: 'var(--surface)', border: '1.5px solid var(--positive)', borderRadius: 14, padding: 14,
      }}>
        <div style={{ fontWeight: 700, fontSize: 'var(--fs-15)', color: 'var(--positive-text)' }}>✓ {t('ai.planCreated')}</div>
        <div style={{ fontSize: 'var(--fs-15)', lineHeight: 1.45, marginTop: 6 }}>{m.text}</div>
        {onViewBudgets && (
          <button type="button" onClick={onViewBudgets} style={{
            marginTop: 10, width: '100%', height: 40, borderRadius: 14, border: 'none', fontWeight: 700, fontSize: 'var(--fs-15)', cursor: 'pointer',
            background: 'var(--surface-sunken)', color: 'var(--q10-text)',
          }}>
            {t('ai.viewBudgets')}
          </button>
        )}
      </section>
    );
  }
  const cards = m.cards && a.ctx ? planCards(plansFor(a.ctx, m.cards.exclude), m.cards.goal, m.cards.months, !!m.cards.perMonth) : null;
  return (<>
    <Bubble from={m.role} text={m.text} llm={m.llm} />
    {m.llm && <LlmFooter />}
    {cards && m.cards && (
      <div role="group" aria-label={t('ai.cardsLabel')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {cards.map((c) => (
          <PlanOption key={c.intensity} c={c} goal={m.cards!.goal} months={m.cards!.months} catName={a.catName} creates={creates}
            onUse={() => onUsePlan(m.cards!.perMonth
              ? { intensity: c.intensity, goal: null, months: m.cards!.months, exclude: m.cards!.exclude, target: Math.max(0, (m.cards!.goal ?? 0) - c.setAside) }
              : { intensity: c.intensity, goal: m.cards!.goal, months: m.cards!.months, exclude: m.cards!.exclude })} />
        ))}
      </div>
    )}
  </>);
}

function PlanOption({ c, goal, months, catName, creates, onUse }: {
  c: PlanCardData; goal: number | null; months: number | null; catName: (id: string) => string; creates: boolean; onUse: () => void;
}) {
  const { t } = useLanguage();
  const name = intensityName(t, c.intensity);
  const v = c.verdict;
  const [note, color] = verdictText(t, c, goal, months);
  // Creating one writes budgets: asked first with what it creates (DIALOGOS.md 2g).
  async function use() {
    if (creates && !(await confirmAction({
      tone: 'q10',
      title: t('cf.createPlanTitle'),
      body: fill(t('cf.createPlanBody'), { name }),
      rows: [
        ...(goal ? [{ label: t('cf.goal'), value: money(goal) }] : []),
        ...(months ? [{ label: t('cf.term'), value: monthsText(t, months) }] : []),
        { label: t('cf.monthly'), value: money(c.total), tone: 'pos' as const },
        ...(c.cuts > 0 ? [{ label: t('cf.cuts'), value: `− ${money(c.cuts)}`, tone: 'neg' as const }] : []),
      ],
      confirmLabel: t('ai.createPlan'),
    }))) return;
    onUse();
  }
  const card: CSSProperties = {
    background: 'var(--surface)', borderRadius: 14, padding: 14,
    border: c.recommended ? '1.5px solid var(--positive)' : '1px solid var(--line)',
  };
  return (
    <section aria-label={name} data-testid={`ai-card-${c.intensity}`} style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ flex: 1, fontWeight: 700, fontSize: 'var(--fs-15)' }}>{name}</span>
        {c.recommended && (
          <span style={{ fontSize: 'var(--fs-12)', fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: 'color-mix(in srgb, var(--positive) 16%, transparent)', color: 'var(--positive-text)' }}>
            {t('ai.recommended')}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
        <span className="figures" style={{ fontSize: 'var(--fs-22)', fontWeight: 700, color: 'var(--positive-text)' }}>+ {money(c.total)}</span>
        <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('ai.extraMonth')}</span>
      </div>
      {(c.top.length > 0 || c.setAside > 0) && (
        <div className="figures" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 4 }}>
          {[...c.top.map((x) => `${catName(x.categoryId)} − ${short(x.cut)}`), ...(c.setAside > 0 ? [fill(t('ai.cardAside'), { aside: short(c.setAside) })] : [])].join(' · ')}
        </div>
      )}
      <div data-testid="ai-verdict" data-kind={v.kind} style={{ fontSize: 'var(--fs-13)', fontWeight: 600, marginTop: 8, color }}>{note}</div>
      <button type="button" onClick={() => void use()} disabled={c.total <= 0} style={{
        marginTop: 10, width: '100%', height: 40, borderRadius: 14, border: 'none', fontWeight: 700, fontSize: 'var(--fs-15)', cursor: 'pointer',
        background: c.recommended ? 'var(--action)' : 'var(--surface-sunken)', color: c.recommended ? 'var(--on-action)' : 'var(--text)',
      }}>
        {t(creates ? 'ai.createPlan' : 'ai.usePlan')}
      </button>
    </section>
  );
}

function verdictText(t: (k: TextKey) => string, c: PlanCardData, goal: number | null, months: number | null): [string, string] {
  const v = c.verdict;
  const green = 'var(--positive-text)';
  const amber = 'var(--q25-text, var(--q25))';
  switch (v.kind) {
    case 'reaches':
      return [fill(t('ai.verdictReaches'), { need: money(v.need), total: money(c.total) }), green];
    case 'short':
      return [v.realisticMonths
        ? fill(t('ai.verdictShort'), { months: monthsText(t, months ?? 0), realistic: monthsText(t, v.realisticMonths) })
        : months ? fill(t('ai.verdictShortNone'), { months: monthsText(t, months) })
        : fill(t('ai.verdictShortMonthly'), { total: money(c.total) }), amber];
    case 'goalMonths':
      return [v.months ? fill(t('ai.verdictGoal'), { goal: short(goal ?? 0), months: monthsText(t, v.months) }) : t('ai.nothingToCut'), 'var(--text-muted)'];
    case 'inMonths':
      return [fill(t('ai.verdictInMonths'), { months: monthsText(t, months ?? 0), amount: short(v.amount) }), 'var(--text-muted)'];
    case 'noGoal':
      return [t(c.intensity === 'gentle' ? 'ai.verdictGentle' : c.intensity === 'balanced' ? 'ai.verdictBalanced' : 'ai.verdictIntense'), 'var(--text-muted)'];
  }
}
