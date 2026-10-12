import { useEffect, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useBreakpoint } from '@/app/useBreakpoint';
import { useVisualViewport } from '@/app/useVisualViewport';
import { CategoryAvatar, CategoryIcon } from '@/components/ui/CategoryIcon';
import { showToast } from '@/components/ui/Toast';
import { useDialogo } from '@/components/ui/useDialogo';
import { deletePlan, savePlan } from '@/data/local/savingsPlans';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import type { CategoryPlan } from '@/domain/savings/types';
import type { Category, SavingsIntensity, SavingsPlan, SavingsPlanUnit } from '@/domain/types';
import { Switch } from '@/features/settings/ui';
import { useLanguage } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { AiIcon, AssistantChat, AssistantHeader, type UsePlan } from './assistant/AssistantChat';
import { questionOf, tipsOf } from './assistant/answers';
import { keyFact } from './assistant/keyFact';
import { useAssistant, useAssistantEnabled, type AssistantState } from './assistant/useAssistant';
import { durationText, fullDate, money, monthYear, reasonText, short } from './text';
import { usePlanDraft, type PlanDraftState, type StartOption } from './usePlanDraft';

type Step = 'main' | 'custom' | 'done' | 'assistant';
type T = (k: TextKey) => string;

const card: CSSProperties = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 20 };
const sectionLabel: CSSProperties = { fontSize: 13, fontWeight: 600, color: 'var(--text-faint)', margin: '22px 4px 8px' };
const sparkle = 'M12 3l1.9 5.1l5.1 1.9l-5.1 1.9l-1.9 5.1l-1.9 -5.1l-5.1 -1.9l5.1 -1.9z M19 15l.8 2.2l2.2 .8l-2.2 .8l-.8 2.2l-.8 -2.2l-2.2 -.8l2.2 -.8z';

export function Sparkle({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={sparkle} />
    </svg>
  );
}

/**
 * "Ayúdame a ahorrar" (PRESUPUESTOS-Y-AHORRO.md, part B; prototype 1a and
 * 3a). Three steps on the phone — Tu plan, Personalizar, Listo — as a full
 * screen coming in from the right, over the tab bar. On desktop, a page
 * inside Análisis: the plan on the left and "Personalizar" always open on
 * the right. Nothing is applied until the user confirms.
 */
export function HelpMeSaveScreen() {
  const desktop = useBreakpoint() === 'desktop';
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fromBudgets = params.get('desde') === 'presupuestos';
  const askFirst = params.get('ai') === '1';
  const d = usePlanDraft();
  const a = useAssistant(d.locked);
  const aiOn = useAssistantEnabled() === true;
  const [step, setStep] = useState<Step>(askFirst ? 'assistant' : 'main');
  const [chatOpen, setChatOpen] = useState(askFirst);
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState<SavingsPlan | null>(null);
  const [busy, setBusy] = useState(false);

  const backTo = fromBudgets ? '/ajustes/presupuestos' : '/analisis';
  const close = () => navigate(backTo);

  async function create() {
    if (busy || d.plan.total <= 0) return;
    setBusy(true);
    try {
      const plan = await savePlan(d.draft);
      if (desktop) navigate('/analisis');
      else { setSaved(plan); setStep('done'); }
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!d.active) return;
    await deletePlan(d.active);
    setConfirming(false);
    showToast(t('save.deleted'));
    navigate(backTo);
  }

  const deleteDialog = confirming && <DeleteConfirm onCancel={() => setConfirming(false)} onConfirm={() => void remove()} />;

  // "Usar este plan" only loads the draft: the user still reviews and creates.
  const usePlan: UsePlan = (p) => {
    d.applyPreset(p);
    if (!desktop) go('main');
  };
  const ask: Ask = (categoryId, name) => {
    if (desktop) setChatOpen(true);
    else go('assistant');
    void a.send(questionOf(t, categoryId, name));
  };
  const cuts = { ask: aiOn ? ask : null, a };

  if (desktop) {
    return (
      <div>
        <button type="button" onClick={close} style={linkButton}>‹ {t(fromBudgets ? 'save.backBudgets' : 'save.backAnalysis')}</button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 6, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0, fontSize: 32, fontWeight: 700, letterSpacing: '-.025em' }}>{t('save.title')}</h1>
          {/* Beside the title, so the open panel never covers "Cerrar AI". */}
          {aiOn && (
            <button type="button" aria-pressed={chatOpen} onClick={() => setChatOpen((o) => !o)} style={{
              height: 36, padding: '0 14px', borderRadius: 12, border: '1px solid var(--line-strong)', fontWeight: 700, fontSize: 14, cursor: 'pointer',
              background: chatOpen ? 'var(--surface-sunken)' : 'color-mix(in srgb, var(--positive) 12%, var(--surface))',
              color: chatOpen ? 'var(--text)' : 'var(--positive-text)',
            }}>
              {t(chatOpen ? 'ai.toggleClose' : 'ai.toggleOpen')}
            </button>
          )}
          <span style={{ flex: 1, textAlign: 'right', fontSize: 14, color: 'var(--text-muted)' }}>{basedOn(t, d.plan)}</span>
        </div>
        {!d.loading && !d.plan.enoughHistory ? <NotEnough /> : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 420px', gap: 24, marginTop: 22, alignItems: 'start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ ...card, padding: 24, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.1fr)', gap: 28, alignItems: 'center' }}>
                <div>
                  <Hero d={d} desktop />
                  <div style={{ fontSize: 13, marginTop: 10, color: 'var(--text-muted)' }}>
                    {fill(t('save.startsEnds'), { start: fullDate(d.startDate, language), end: fullDate(d.endDate, language) })}
                  </div>
                </div>
                <Distribution d={d} desktop />
              </div>
              <Feasibility d={d} />
              <section aria-label={t('save.whereToCut')} style={{ ...card, overflow: 'hidden' }}>
                <div style={{ padding: '16px 20px 6px', fontWeight: 700, fontSize: 16 }}>{t('save.whereToCut')}</div>
                {cutsOf(d).map((c) => <CutRowDesktop key={c.categoryId} c={c} d={d} {...cuts} />)}
                {cutsOf(d).length === 0 && <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>{t('save.noCuts')}</div>}
                <ResetCuts d={d} style={{ padding: '10px 20px' }} />
                <NotTouched d={d} style={{ padding: '12px 20px', borderTop: '1px solid var(--line)', margin: 0 }} />
              </section>
              {othersOf(d).length > 0 && (
                <section aria-label={t('save.otherCats')} style={{ ...card, overflow: 'hidden' }}>
                  <div style={{ padding: '16px 20px 6px', fontWeight: 700, fontSize: 16 }}>{t('save.otherCats')}</div>
                  {othersOf(d).map((c) => <CutRowDesktop key={c.categoryId} c={c} d={d} testId="other" />)}
                </section>
              )}
            </div>
            <aside aria-label={t('save.customize')} style={{ ...card, padding: 20, position: 'sticky', top: 20 }}>
              <div style={{ fontWeight: 700, fontSize: 17 }}>{t('save.customize')}</div>
              <Customize d={d} compact />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 20, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>{t(d.mode === 'goal' ? 'save.footGoal' : 'save.footMonthly')}</span>
                <span className="figures" style={{ fontSize: 20, fontWeight: 700, color: 'var(--positive-text)' }}>{money(d.perMonth)}</span>
              </div>
              <Cta d={d} onClick={() => void create()} style={{ marginTop: 12, width: '100%', height: 48, fontSize: 15 }} />
              {d.active && (
                <button type="button" onClick={() => setConfirming(true)} style={{ ...dangerLink, marginTop: 6, width: '100%', height: 38 }}>{t('save.delete')}</button>
              )}
            </aside>
          </div>
        )}
        {aiOn && chatOpen && <AssistantPanel a={a} onClose={() => setChatOpen(false)} onUsePlan={usePlan} />}
        {deleteDialog}
      </div>
    );
  }

  // Phone: a full screen over the tab bar.
  const backLabel = step === 'custom' ? t('save.backPlan') : t(fromBudgets ? 'save.backBudgets' : 'save.backAnalysis');
  const stepLabel = t(step === 'main' ? 'save.step1' : step === 'custom' ? 'save.step2' : 'save.step3');
  const top = () => document.getElementById('plan-scroll')?.scrollTo({ top: 0 });
  function go(s: Step) { setStep(s); requestAnimationFrame(top); }

  if (step === 'assistant') {
    return (
      <ViewportOverlay label={t('ai.name')}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44, flex: 'none' }}>
          <button type="button" onClick={() => go('main')} style={linkButton}>
            <span aria-hidden style={{ fontSize: 24, lineHeight: 1 }}>‹</span>{t('ai.back')}
          </button>
          <span style={{ fontSize: 12, color: 'var(--text-faint)', fontWeight: 600 }}>{t('ai.step')}</span>
        </div>
        <div style={{ flex: 'none', padding: '6px 0 4px' }}><AssistantHeader /></div>
        <AssistantChat a={a} desktop={false} onUsePlan={usePlan} />
      </ViewportOverlay>
    );
  }

  return (
    <div
      role="region"
      aria-label={t('save.title')}
      style={{
        position: 'fixed', inset: 0, zIndex: 45, background: 'var(--paper)',
        animation: 'slideInRight .38s var(--ease-spring-out)',
      }}
    >
      <div id="plan-scroll" className="noscroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto', padding: 'calc(var(--safe-top) + 12px) 20px 230px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44 }}>
          <button type="button" onClick={() => (step === 'custom' ? go('main') : close())} style={linkButton}>
            <span aria-hidden style={{ fontSize: 24, lineHeight: 1 }}>‹</span>{backLabel}
          </button>
          <span style={{ fontSize: 12, color: 'var(--text-faint)', fontWeight: 600 }}>{stepLabel}</span>
        </div>

        {step === 'main' && (<>
          <h1 style={titleStyle}>{t('save.title')}</h1>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>{basedOn(t, d.plan)}</p>
          {aiOn && <AskEntry onClick={() => go('assistant')} />}
          {!d.loading && !d.plan.enoughHistory ? <NotEnough /> : (<>
            <div style={{ textAlign: 'center', padding: '26px 0 18px' }}>
              <Hero d={d} />
              <button
                type="button"
                onClick={() => go('custom')}
                style={{
                  marginTop: 12, display: 'inline-flex', alignItems: 'center', gap: 6, height: 30, padding: '0 12px', borderRadius: 15,
                  border: '1px solid var(--line-strong)', background: 'var(--surface)', fontSize: 12, fontWeight: 600, color: 'var(--text)', cursor: 'pointer',
                }}
              >
                {fill(t('save.startsPill'), { date: fullDate(d.startDate, language) })}
                <span style={{ color: 'var(--q10-text)' }}>{t('save.change')}</span>
              </button>
            </div>
            <Feasibility d={d} />
            <div style={{ ...card, padding: 16 }}><Distribution d={d} /></div>
            <div style={sectionLabel}>{t('save.whereToCut')}</div>
            <div role="list" aria-label={t('save.whereToCut')} style={{ ...card, overflow: 'hidden' }}>
              {cutsOf(d).map((c, i) => <CutRow key={c.categoryId} c={c} d={d} first={i === 0} {...cuts} />)}
              {cutsOf(d).length === 0 && <div style={{ padding: 18, textAlign: 'center', fontSize: 14, color: 'var(--text-muted)' }}>{t('save.noCuts')}</div>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-faint)', margin: '8px 4px 0', lineHeight: 1.45 }}>{t('save.tapToAdjust')}</div>
            <ResetCuts d={d} />
            {othersOf(d).length > 0 && (<>
              <div style={sectionLabel}>{t('save.otherCats')}</div>
              <div role="list" aria-label={t('save.otherCats')} style={{ ...card, overflow: 'hidden' }}>
                {othersOf(d).map((c, i) => <CutRow key={c.categoryId} c={c} d={d} first={i === 0} testId="other" />)}
              </div>
            </>)}
            <NotTouched d={d} />
          </>)}
        </>)}

        {step === 'custom' && (<>
          <h1 style={titleStyle}>{t('save.customizeTitle')}</h1>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>{t('save.recalcs')}</p>
          <Customize d={d} />
        </>)}

        {step === 'done' && saved && <Done plan={saved} d={d} />}
      </div>

      <div style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, padding: '14px 20px calc(var(--safe-bottom) + 24px)',
        background: 'linear-gradient(transparent, var(--paper) 26%)', display: 'flex', flexDirection: 'column', gap: 8,
      }}>
        {step === 'main' && d.plan.enoughHistory && (<>
          <Cta d={d} onClick={() => void create()} style={{ height: 52, fontSize: 16 }} />
          <button type="button" onClick={() => go('custom')} style={secondaryButton}>{t('save.customize')}</button>
          {d.active && <button type="button" onClick={() => setConfirming(true)} style={{ ...dangerLink, height: 36 }}>{t('save.delete')}</button>}
        </>)}
        {step === 'main' && !d.plan.enoughHistory && !d.loading && (
          <button type="button" onClick={close} style={secondaryButton}>{backLabel}</button>
        )}
        {step === 'custom' && (<>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0 4px', fontSize: 14 }}>
            <span style={{ color: 'var(--text-muted)' }}>{t(d.mode === 'goal' ? 'save.footGoal' : 'save.footMonthly')}</span>
            <span className="figures" data-testid="plan-foot-amount" style={{ fontWeight: 700, color: 'var(--positive-text)' }}>{money(d.perMonth)}</span>
          </div>
          <button type="button" onClick={() => go('main')} style={primaryButton}>{t('save.seePlan')}</button>
        </>)}
        {step === 'done' && (<>
          <button type="button" onClick={() => navigate('/ajustes/presupuestos')} style={primaryButton}>{t('save.seeBudgets')}</button>
          <button type="button" onClick={() => navigate('/analisis')} style={secondaryButton}>{t('save.backToAnalysis')}</button>
        </>)}
      </div>
      {deleteDialog}
    </div>
  );
}

const linkButton: CSSProperties = {
  border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 16, fontWeight: 500, cursor: 'pointer', padding: 0,
  display: 'flex', alignItems: 'center', gap: 4,
};
const titleStyle: CSSProperties = { margin: '4px 0 4px', fontSize: 30, fontWeight: 700, letterSpacing: '-.025em' };
const primaryButton: CSSProperties = {
  height: 52, borderRadius: 16, border: 'none', background: 'var(--q10)', color: 'var(--on-accent)', fontWeight: 700, fontSize: 16, cursor: 'pointer',
};
const secondaryButton: CSSProperties = {
  height: 46, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'var(--paper)', fontWeight: 600, fontSize: 15,
  cursor: 'pointer', color: 'var(--text)',
};
const dangerLink: CSSProperties = { border: 'none', background: 'none', color: 'var(--danger-text)', fontWeight: 600, fontSize: 14, cursor: 'pointer' };

function basedOn(t: T, plan: { historyMonths: number; partial: boolean }): string {
  if (plan.partial) return t('save.basedOnPartial');
  const months = plan.historyMonths;
  if (months <= 1) return t('save.basedOn1');
  return months >= 3 ? t('save.basedOn') : fill(t('save.basedOnN'), { n: months });
}

/** The categories the plan cuts, biggest cut first. */
function cutsOf(d: PlanDraftState): CategoryPlan[] {
  return d.plan.categories.filter((c) => c.cut > 0 || c.custom).sort((a, b) => b.cut - a.cut);
}

function catOf(d: PlanDraftState, id: string): { name: string; icon: string; color: string } {
  const c: Category | undefined = d.categoryById.get(id);
  return { name: c?.name ?? id, icon: c?.icon ?? 'other', color: c ? categoryColor(c) : UNCATEGORIZED_COLOR };
}

function NotEnough() {
  const { t } = useLanguage();
  return (
    <div style={{ ...card, padding: 20, marginTop: 22, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>{t('save.notEnough')}</div>
  );
}

function Hero({ d, desktop = false }: { d: PlanDraftState; desktop?: boolean }) {
  const { t, language } = useLanguage();
  const goal = d.mode === 'goal';
  const label = goal ? fill(t('save.heroGoal'), { goal: d.goalName.trim() || t('save.yourGoal') }) : t('save.heroMonthly');
  const months = d.plan.goalMonths;
  const sub = goal && months
    ? fill(t(months === 1 ? 'save.heroSubGoal1' : 'save.heroSubGoal'), { n: months, date: monthYear(d.endDate, language) })
    : d.plan.alreadySaving > 0 ? fill(t('save.heroSubMonthly'), { saved: short(d.plan.alreadySaving) }) : t('save.heroSubMonthlyNone');
  return (
    <div>
      <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>{label}</div>
      <div className="figures" data-testid="plan-hero-amount" style={{ fontSize: 48, fontWeight: 700, letterSpacing: '-.035em', color: 'var(--positive-text)', marginTop: desktop ? 0 : 4 }}>
        {money(d.perMonth)}
      </div>
      <div style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: desktop ? 4 : 6 }}>{sub}</div>
    </div>
  );
}

/** How doable the plan is, in words: never a cap, always the user's call. */
function Feasibility({ d }: { d: PlanDraftState }) {
  const { t } = useLanguage();
  const p = d.plan;
  if (p.total <= 0 && p.shortBy <= 0) return null;
  if (p.level === 'ok' && (d.mode !== 'monthly' || !d.hasTarget)) return null;
  const tone = p.level === 'ok' ? 'var(--positive)' : p.level === 'stretch' ? 'var(--q25)' : 'var(--danger)';
  const color = p.level === 'ok' ? 'var(--positive-text)' : p.level === 'stretch' ? 'var(--q25-text, var(--q25))' : 'var(--danger-text)';
  const key: Record<typeof p.level, TextKey> = { ok: 'save.levelOk', stretch: 'save.levelStretch', hard: 'save.levelHard', short: 'save.levelShort' };
  return (
    <div role="note" data-testid="plan-feasibility" data-level={p.level} style={{
      display: 'flex', gap: 8, padding: '10px 12px', borderRadius: 12, marginBottom: 12, fontSize: 13, lineHeight: 1.45,
      background: `color-mix(in srgb, ${tone} 12%, transparent)`, color,
    }}>
      <span aria-hidden style={{ fontWeight: 700 }}>{p.level === 'ok' ? '✓' : '!'}</span>
      <span>{fill(t(key[p.level]), { want: money(p.want), max: money(p.maxCut), total: money(p.total) })}</span>
    </div>
  );
}

function Distribution({ d, desktop = false }: { d: PlanDraftState; desktop?: boolean }) {
  const { t } = useLanguage();
  const p = d.plan;
  const parts = [
    { key: 'fixed', label: t('save.distFixed'), value: p.fixedTotal, color: 'var(--cat-hogar)' },
    { key: 'daily', label: t('save.distDaily'), value: p.dailyTotal, color: 'var(--q10)' },
    { key: 'saving', label: t('save.distSaving'), value: p.alreadySaving, color: 'var(--cat-ahorro)' },
    { key: 'plan', label: t('save.distPlan'), value: d.perMonth, color: 'var(--positive)' },
    { key: 'free', label: t('save.distFree'), value: Math.max(0, p.free - (d.perMonth - p.total)), color: 'var(--line-strong)' },
  ].filter((x) => x.value > 0);
  return (
    <div>
      <div style={{ fontWeight: 700, fontSize: desktop ? 15 : 16 }}>{t('save.howMoney')}</div>
      <div aria-hidden style={{ display: 'flex', gap: 3, height: 12, margin: desktop ? '12px 0' : '14px 0 12px' }}>
        {parts.map((x) => <span key={x.key} style={{ flex: x.value, background: x.color, borderRadius: 6, minWidth: 4 }} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: desktop ? '6px 14px' : '8px 12px' }}>
        {parts.map((x) => (
          <div key={x.key} style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: x.color, flex: 'none' }} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.label}</span>
            <span className="figures" style={{ fontSize: 12, fontWeight: 700 }}>{short(x.value)}</span>
          </div>
        ))}
      </div>
      {p.setAside > 0 && (
        <p data-testid="plan-aside" style={{ margin: '12px 0 0', fontSize: 13, lineHeight: 1.45, color: 'var(--text-muted)' }}>
          {fill(t(d.perMonth > p.total ? 'save.asideIncluded' : 'save.asideHint'), { surplus: short(p.surplus), aside: short(p.setAside) })}
        </p>
      )}
    </div>
  );
}

function fromTo(t: T, c: CategoryPlan, weekly: boolean): string {
  const limit = c.avg - c.cut;
  return weekly
    ? fill(t('save.fromToWeekly'), { avg: short(c.avg), limit: short(limit), week: short((limit * 12) / 52) })
    : fill(t('save.fromTo'), { avg: short(c.avg), limit: short(limit) });
}

function EffortTag({ c }: { c: CategoryPlan }) {
  const { t } = useLanguage();
  if (c.cut <= 0 || c.effort === 'ok') return null;
  const hard = c.effort === 'hard';
  return (
    <span style={{
      fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 7, flex: 'none',
      background: `color-mix(in srgb, ${hard ? 'var(--danger)' : 'var(--q25)'} 14%, transparent)`,
      color: hard ? 'var(--danger-text)' : 'var(--q25-text, var(--q25))',
    }}>
      {t(hard ? 'save.effortHard' : 'save.effortStretch')}
    </span>
  );
}

/** Why this cut: the data behind it, or that it's the user's call. */
function whyText(t: T, c: CategoryPlan): string {
  if (c.custom) return t(c.fixed ? 'save.whyFixed' : 'save.whyCustom');
  if (!c.reason) return t('save.whyStretch');
  return c.cut > c.cap ? `${reasonText(t, c.reason)} ${t('save.whyStretch')}` : reasonText(t, c.reason);
}

/** The cut of one category, by hand: − / + by the rounding unit, up to its whole average. */
function CutStepper({ c, d }: { c: CategoryPlan; d: PlanDraftState }) {
  const { t } = useLanguage();
  const name = catOf(d, c.categoryId).name;
  const label = fill(t('save.cutOf'), { name });
  const max = Math.floor(c.avg / d.cutStep) * d.cutStep;
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('save.cutBy')}</span>
      <MiniStepper label={label} text={`− ${short(c.cut)}`} width={84}
        onDec={() => d.setCut(c.categoryId, Math.max(0, c.cut - d.cutStep))}
        onInc={() => d.setCut(c.categoryId, Math.min(max, c.cut + d.cutStep))} />
    </span>
  );
}

type Ask = (categoryId: string, name: string) => void;
interface CutExtras { ask?: Ask | null; a?: AssistantState }

/**
 * The amber key fact, the why, three tips and the button to ask Step up AI
 * (AHORRO-AI.md §2). Only for a category the plan cuts; fixed and "No
 * tocar" keep their short line.
 */
function CutDetails({ c, d, ask, a, desktop = false }: { c: CategoryPlan; d: PlanDraftState; desktop?: boolean } & CutExtras) {
  const { t } = useLanguage();
  const name = catOf(d, c.categoryId).name;
  const cut = c.cut > 0 || c.custom;
  const fact = cut && !c.fixed ? keyFact(t, c, a?.ctx ?? null) : null;
  const tips = cut && !c.fixed && !c.locked ? tipsOf(t, c.categoryId) : [];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {fact && <span data-testid="cut-fact" className="figures" style={{ fontSize: 12, fontWeight: 700, color: 'var(--q25-text, var(--q25))' }}>{fact}</span>}
      {cut && (
        <span style={{ display: 'block', fontSize: 13, color: 'var(--text)', lineHeight: 1.45, ...(desktop ? {} : { padding: '9px 11px', borderRadius: 10, background: 'var(--paper)' }) }}>
          {whyText(t, c)}
        </span>
      )}
      {!cut && c.fixed && <span style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>{t('save.whyFixed')}</span>}
      {tips.length > 0 && (
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>{t('ai.tipsTitle')}</div>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {tips.map((x) => (
              <li key={x} style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: 1.4 }}>
                <span aria-hidden style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--positive)', flex: 'none', marginTop: 7 }} />
                {x}
              </li>
            ))}
          </ul>
        </div>
      )}
      {ask && cut && !c.fixed && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); ask(c.categoryId, name); }}
          style={{ alignSelf: 'flex-start', textAlign: 'left', border: 'none', background: 'none', padding: '2px 0', color: 'var(--positive-text)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
        >
          {fill(t('ai.askAbout'), { name: name.toLowerCase() })}
        </button>
      )}
    </div>
  );
}

function CutRow({ c, d, first, testId = 'cut', ask, a }: { c: CategoryPlan; d: PlanDraftState; first: boolean; testId?: string } & CutExtras) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const cat = catOf(d, c.categoryId);
  const toggle = () => setOpen((o) => !o);
  // A div, not a <button>: the open row holds buttons (the AI's, the stepper's).
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
  };
  return (
    <div role="listitem" style={{ borderTop: first ? 'none' : '1px solid var(--line)' }}>
      <div
        role="button"
        tabIndex={0}
        data-testid={`${testId}-${c.categoryId}`}
        aria-expanded={open}
        aria-label={`${cat.name}: − ${short(c.cut)}`}
        onClick={toggle}
        onKeyDown={onKey}
        style={{ width: '100%', boxSizing: 'border-box', display: 'flex', gap: 12, padding: '12px 14px', cursor: 'pointer', textAlign: 'left', alignItems: 'flex-start', color: 'var(--text)' }}
      >
        <CategoryAvatar icon={cat.icon} color={cat.color} size={36} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600 }}>{cat.name}</span>
            <EffortTag c={c} />
            <span className="figures" style={{ fontSize: 13, fontWeight: 700, color: c.cut > 0 ? 'var(--positive-text)' : 'var(--text-faint)' }}>− {short(c.cut)}</span>
          </span>
          <span className="figures" style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>
            {c.cut > 0 ? fromTo(t, c, d.weekly) : otherSub(t, c)}
          </span>
        </span>
      </div>
      {open && (
        <div style={{ padding: '0 14px 12px 62px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <CutDetails c={c} d={d} ask={ask} a={a} />
          <CutStepper c={c} d={d} />
        </div>
      )}
    </div>
  );
}

/**
 * Desktop (AHORRO-AI.md §4): icon | name | details | stepper, always open,
 * top-aligned. The name column is 160 px, not 220: the row keeps its
 * stepper, and the details need the room.
 */
function CutRowDesktop({ c, d, testId = 'cut', ask, a }: { c: CategoryPlan; d: PlanDraftState; testId?: string } & CutExtras) {
  const { t } = useLanguage();
  const cat = catOf(d, c.categoryId);
  const hasDetails = c.cut > 0 || c.custom || c.fixed;
  return (
    <div data-testid={`${testId}-${c.categoryId}`} style={{ display: 'grid', gridTemplateColumns: '36px 160px minmax(0,1fr) auto', gap: '6px 14px', alignItems: 'start', padding: '14px 20px', borderTop: '1px solid var(--line)' }}>
      <CategoryAvatar icon={cat.icon} color={cat.color} size={36} />
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 600 }}>{cat.name}<EffortTag c={c} /></span>
        <span className="figures" style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>
          {c.cut > 0 ? fromTo(t, c, d.weekly) : otherSub(t, c)}
        </span>
      </span>
      <div style={{ minWidth: 0 }}>{hasDetails && <CutDetails c={c} d={d} ask={ask} a={a} desktop />}</div>
      <MiniStepper label={fill(t('save.cutOf'), { name: cat.name })} text={`− ${short(c.cut)}`} width={84}
        onDec={() => d.setCut(c.categoryId, Math.max(0, c.cut - d.cutStep))}
        onInc={() => d.setCut(c.categoryId, Math.min(Math.floor(c.avg / d.cutStep) * d.cutStep, c.cut + d.cutStep))} />
    </div>
  );
}

/** Phone: the way into Step up AI, under the plan's subtitle. */
function AskEntry({ onClick }: { onClick: () => void }) {
  const { t } = useLanguage();
  return (
    <button type="button" onClick={onClick} style={{
      width: '100%', marginTop: 14, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 18,
      border: '1px solid var(--line)', background: 'var(--surface)', cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
    }}>
      <AiIcon size={36} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>{t('ai.entryTitle')}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>{t('ai.entrySub')}</span>
      </span>
      <span aria-hidden style={{ color: 'var(--text-faint)', fontSize: 20 }}>›</span>
    </button>
  );
}

/**
 * Desktop: Step up AI as a 460 px panel on the right, over the page and
 * always in view, so the input never scrolls away; the rest of the page
 * keeps working. Esc closes it.
 */
function AssistantPanel({ a, onClose, onUsePlan }: { a: AssistantState; onClose: () => void; onUsePlan: UsePlan }) {
  const { t } = useLanguage();
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <aside aria-label={t('ai.name')} data-testid="ai-panel" style={{
      position: 'fixed', top: 0, right: 0, zIndex: 40, width: 460, maxWidth: '100vw', height: 'min(100dvh, 900px)', boxSizing: 'border-box',
      background: 'var(--paper)', borderLeft: '1px solid var(--line)', boxShadow: '-24px 0 50px color-mix(in srgb, black 22%, transparent)',
      display: 'flex', flexDirection: 'column',
    }}>
      <div style={{ padding: '20px 22px', borderBottom: '1px solid var(--line)', flex: 'none' }}><AssistantHeader onClose={onClose} /></div>
      <AssistantChat a={a} desktop onUsePlan={onUsePlan} />
    </aside>
  );
}

/** Under a category the plan leaves alone: its average, and whether it's fixed. */
function otherSub(t: T, c: CategoryPlan): string {
  return fill(t(c.fixed ? 'save.catFixedAvg' : 'save.catAvg'), { avg: short(c.avg) });
}

/** Categories the plan doesn't cut but the user still can (not "No tocar"). */
function othersOf(d: PlanDraftState): CategoryPlan[] {
  return d.plan.categories.filter((c) => c.cut === 0 && !c.custom && !c.locked && c.avg >= d.cutStep);
}

function ResetCuts({ d, style }: { d: PlanDraftState; style?: CSSProperties }) {
  const { t } = useLanguage();
  if (!d.hasCustomCuts) return null;
  return (
    <button type="button" onClick={d.resetCuts} style={{ border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: '8px 4px', ...style }}>
      {t('save.resetCuts')}
    </button>
  );
}

function NotTouched({ d, style }: { d: PlanDraftState; style?: CSSProperties }) {
  const { t } = useLanguage();
  const names = d.plan.categories.filter((c) => c.locked || (c.fixed && !c.custom)).map((c) => {
    const name = catOf(d, c.categoryId).name;
    return c.fixed ? fill(t('save.fixedSuffix'), { name }) : name;
  });
  if (names.length === 0) return null;
  return (
    <div style={{ fontSize: 12, color: 'var(--text-faint)', margin: '10px 4px 0', lineHeight: 1.45, ...style }}>
      {fill(t('save.notTouched'), { list: names.join(', ') })}
    </div>
  );
}

function Cta({ d, onClick, style }: { d: PlanDraftState; onClick: () => void; style: CSSProperties }) {
  const { t } = useLanguage();
  const on = d.plan.total > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!on}
      style={{
        borderRadius: 16, border: 'none', fontWeight: 700, cursor: on ? 'pointer' : 'default',
        background: on ? 'var(--positive)' : 'var(--surface-sunken)', color: on ? 'var(--paper)' : 'var(--text-faint)', ...style,
      }}
    >
      {t(d.active ? 'save.update' : 'save.create')}
    </button>
  );
}

/** A segmented row on --paper, the prototype's `segx`. */
function Seg<V extends string>({ label, options, value, onChange, small = false }: {
  label: string; options: Array<[V, string]>; value: V | null; onChange: (v: V) => void; small?: boolean;
}) {
  return (
    <div role="group" aria-label={label} style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: '1fr', background: 'var(--paper)', borderRadius: 12, padding: 3 }}>
      {options.map(([v, l]) => {
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(v)}
            style={{
              height: 34, border: 'none', borderRadius: 9, cursor: 'pointer', fontWeight: 600, fontSize: small ? 11.5 : 13, padding: '0 2px',
              whiteSpace: 'nowrap', letterSpacing: small ? '-.01em' : undefined, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis',
              background: on ? 'var(--line-strong)' : 'transparent', color: on ? 'var(--text)' : 'var(--text-faint)',
            }}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

function MiniStepper({ label, text, onDec, onInc, dec = '−', inc = '+', width = 74 }: {
  label: string; text: string; onDec: () => void; onInc: () => void; dec?: string; inc?: string; width?: number;
}) {
  const { t } = useLanguage();
  const btn: CSSProperties = { width: 32, height: 32, border: 'none', borderRadius: 9, background: 'var(--surface-sunken)', cursor: 'pointer', fontSize: 18, color: 'var(--text)' };
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'var(--paper)', borderRadius: 12, padding: 3, flex: 'none' }}>
      <button type="button" aria-label={fill(t('set.stepLess'), { label })} onClick={onDec} style={btn}>{dec}</button>
      <span aria-live="polite" aria-label={label} className="figures" style={{ minWidth: width, textAlign: 'center', fontWeight: 700, fontSize: 14 }}>{text}</span>
      <button type="button" aria-label={fill(t('set.stepMore'), { label })} onClick={onInc} style={btn}>{inc}</button>
    </span>
  );
}

function Group({ title, compact, children, hint }: { title: string; compact: boolean; children: ReactNode; hint?: string }) {
  if (compact) {
    return (
      <section aria-label={title}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-faint)', margin: '18px 0 8px' }}>{title}</div>
        {children}
      </section>
    );
  }
  return (
    <section aria-label={title}>
      <div style={sectionLabel}>{title}</div>
      {hint && <div style={{ fontSize: 12, color: 'var(--text-muted)', margin: '-2px 4px 8px' }}>{hint}</div>}
      {children}
    </section>
  );
}

/** Personalizar: Objetivo, ¿Cuándo empieza?, Intensidad, Duración, Categorías. */
function Customize({ d, compact = false }: { d: PlanDraftState; compact?: boolean }) {
  const { t, language } = useLanguage();
  const box: CSSProperties = compact ? {} : { ...card, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 };
  const unitNames: Record<SavingsPlanUnit, string> = { days: t('save.days'), weeks: t('save.weeks'), months: t('save.months'), year: t('save.year') };
  const startNote = d.start === 'this'
    ? fill(t('save.startNoteThis'), { date: fullDate(d.startDate, language) })
    : d.start === 'period'
      ? fill(t('save.startNotePeriod'), { date: fullDate(d.startDate, language) })
      : fill(t('save.startNoteLater'), { date: fullDate(d.startDate, language) });
  const intensityNote: Record<SavingsIntensity, TextKey> = { gentle: 'save.gentleNote', balanced: 'save.balancedNote', intense: 'save.intenseNote' };
  const goalMonths = d.plan.goalMonths;

  const objective = (
    <Group title={t('save.goalSection')} compact={compact}>
      <div style={box}>
        <Seg label={t('save.goalSection')} value={d.mode} onChange={d.setMode}
          options={[['monthly', t('save.modeMonthly')], ['goal', t('save.modeGoal')]]} />
        {d.mode === 'monthly' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: compact ? 12 : 0 }}>
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 14 }}>{t('save.wantMonthly')}</span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{fill(t('save.maxSensible'), { max: money(d.plan.maxCut) })}</span>
            </span>
            <MiniStepper label={t('save.wantMonthly')} text={short(d.target)} width={compact ? 84 : 74}
              onDec={() => d.setTarget(d.target - d.unitStep)} onInc={() => d.setTarget(d.target + d.unitStep)} />
          </div>
        ) : (
          <div style={{ marginTop: compact ? 12 : 0 }}>
            <div style={{ display: 'flex', flexDirection: compact ? 'row' : 'column', gap: compact ? 10 : 12 }}>
              <input
                value={d.goalName}
                onChange={(e) => d.setGoalName(e.target.value)}
                placeholder={t('save.goalName')}
                aria-label={t('save.goalName')}
                maxLength={80}
                style={{
                  flex: 1, minWidth: 0, width: '100%', boxSizing: 'border-box', height: 44, borderRadius: 12, border: '1px solid var(--line-strong)',
                  background: 'var(--paper)', color: 'var(--text)', fontSize: compact ? 14 : 15, padding: '0 12px', outline: 'none',
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {!compact && <span style={{ flex: 1, fontSize: 14 }}>{t('save.goalHowMuch')}</span>}
                <MiniStepper label={t('save.goalHowMuch')} text={short(d.goalAmount)} width={compact ? 84 : 74}
                  onDec={() => d.setGoalAmount(d.goalAmount - d.goalStep)} onInc={() => d.setGoalAmount(d.goalAmount + d.goalStep)} />
              </div>
            </div>
            {d.perMonth > 0 && goalMonths != null && (
              <div style={{ fontSize: compact ? 12 : 13, color: 'var(--positive-text)', marginTop: compact ? 8 : 10 }}>
                {fill(t(goalMonths === 1 ? 'save.goalEta1' : 'save.goalEta'), { amount: money(d.perMonth), n: goalMonths })}
              </div>
            )}
          </div>
        )}
      </div>
    </Group>
  );

  const startOptions: Array<[StartOption, string]> = [
    ['this', t('save.startThis')], ['period', t('save.startPeriod')], ['next', t('save.startNext')], ['other', t('save.startOther')],
  ];
  const whenStarts = (
    <Group title={t('save.whenStarts')} compact={compact}>
      <div style={box}>
        <Seg label={t('save.whenStarts')} value={d.start === 'keep' ? null : d.start} onChange={d.setStart} options={startOptions} small />
        {d.start === 'other' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: compact ? 10 : 0 }}>
            <span style={{ fontSize: 14 }}>{t('save.startMonth')}</span>
            <MiniStepper label={t('save.startMonth')} text={monthYear(`${d.startMonthShown.y}-${String(d.startMonthShown.m).padStart(2, '0')}-01`, language)} dec="‹" inc="›" width={84}
              onDec={() => d.setStartOffset(d.startOffset - 1)} onInc={() => d.setStartOffset(d.startOffset + 1)} />
          </div>
        )}
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45, marginTop: compact ? 8 : 0 }}>{startNote}</div>
      </div>
    </Group>
  );

  const intensity = (
    <Group title={t('save.intensity')} compact={compact}>
      <div style={compact ? {} : { ...card, padding: 14 }}>
        <Seg label={t('save.intensity')} value={d.intensity} onChange={d.setIntensity}
          options={[['gentle', t('save.gentle')], ['balanced', t('save.balanced')], ['intense', t('save.intense')]]} />
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: compact ? 8 : 10, lineHeight: 1.45 }}>{t(intensityNote[d.intensity])}</div>
      </div>
    </Group>
  );

  const duration = (
    <Group title={t('save.duration')} compact={compact}>
      <div style={box}>
        {d.mode === 'goal' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: compact ? 10 : 0 }}>
            <span style={{ flex: 1, fontSize: 14 }}>{t('save.untilGoal')}</span>
            <Switch on={d.untilGoal} onChange={d.setUntilGoal} label={t('save.untilGoal')} />
          </div>
        )}
        {!d.byGoal && (
          <div style={compact ? { display: 'flex', gap: 10, alignItems: 'center' } : {}}>
            <div style={{ flex: 1 }}>
              <Seg label={t('save.duration')} value={d.unit} onChange={d.setUnit} small={compact}
                options={(['days', 'weeks', 'months', 'year'] as const).map((u) => [u, unitNames[u]])} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: compact ? 0 : 12 }}>
              {!compact && <span style={{ flex: 1, fontSize: 14 }}>{t('save.howMany')}</span>}
              <MiniStepper label={t('save.howMany')} text={durationText(t, d.unit, d.n)} width={compact ? 84 : 74}
                onDec={() => d.setN(d.n - 1)} onInc={() => d.setN(d.n + 1)} />
            </div>
          </div>
        )}
        <div style={{ fontSize: compact ? 12 : 13, color: 'var(--text-muted)', marginTop: compact ? 8 : 0 }}>
          {fill(t('save.startsAndEnds'), { start: fullDate(d.startDate, language), end: fullDate(d.endDate, language) })}
          {d.weekly ? t('save.weeklyNote') : ''}
        </div>
      </div>
    </Group>
  );

  const cats = d.plan.categories;
  const state = (c: CategoryPlan) => (c.fixed ? t('save.fixed') : c.locked ? t('save.dontTouch') : t('save.adjustable'));
  const categories = (
    <Group title={t('save.categories')} compact={compact} hint={t('save.categoriesHint')}>
      {compact ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {cats.map((c) => {
            const cat = catOf(d, c.categoryId);
            const off = c.fixed || c.locked;
            return (
              <button
                key={c.categoryId}
                type="button"
                aria-pressed={!off}
                disabled={c.fixed}
                title={subOf(t, c)}
                aria-label={fill(t('save.catToggle'), { name: cat.name, state: state(c) })}
                onClick={() => d.toggleLocked(c.categoryId)}
                style={{
                  height: 32, padding: '0 11px 0 8px', borderRadius: 16, border: '1px solid var(--line-strong)', cursor: c.fixed ? 'default' : 'pointer',
                  background: off ? 'var(--surface-sunken)' : 'color-mix(in srgb, var(--positive) 14%, transparent)',
                  color: off ? 'var(--text-muted)' : 'var(--positive-text)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600,
                }}
              >
                <span aria-hidden style={{ display: 'flex', color: cat.color }}><CategoryIcon icon={cat.icon} size={14} /></span>
                {cat.name} · {state(c)}
              </button>
            );
          })}
        </div>
      ) : (
        <div style={{ ...card, overflow: 'hidden' }}>
          {cats.map((c, i) => {
            const cat = catOf(d, c.categoryId);
            const off = c.fixed || c.locked;
            return (
              <button
                key={c.categoryId}
                type="button"
                disabled={c.fixed}
                aria-pressed={!off}
                aria-label={fill(t('save.catToggle'), { name: cat.name, state: state(c) })}
                onClick={() => d.toggleLocked(c.categoryId)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', border: 'none', background: 'none',
                  borderTop: i === 0 ? 'none' : '1px solid var(--line)', cursor: c.fixed ? 'default' : 'pointer', textAlign: 'left', color: 'var(--text)',
                }}
              >
                <CategoryAvatar icon={cat.icon} color={cat.color} size={36} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 500 }}>{cat.name}</span>
                  <span className="figures" style={{ display: 'block', fontSize: 12, color: c.fixed ? 'var(--text-faint)' : 'var(--text-muted)' }}>{subOf(t, c)}</span>
                </span>
                <span style={{
                  display: 'flex', alignItems: 'center', height: 30, padding: '0 11px', borderRadius: 15, fontSize: 12, fontWeight: 700, flex: 'none',
                  background: off ? 'var(--surface-sunken)' : 'color-mix(in srgb, var(--positive) 14%, transparent)',
                  color: off ? 'var(--text-muted)' : 'var(--positive-text)',
                }}>
                  {state(c)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Group>
  );

  // Desktop panel order (3a): Objetivo, ¿Cuándo empieza?, Intensidad, Duración, Categorías.
  // Phone (1a): Objetivo, Intensidad, ¿Cuándo empieza?, Duración, Categorías.
  return compact
    ? <>{objective}{whenStarts}{intensity}{duration}{categories}</>
    : <>{objective}{intensity}{whenStarts}{duration}{categories}</>;
}

function subOf(t: T, c: CategoryPlan): string {
  if (c.fixed) return t('save.catFixedSub');
  if (c.locked || c.cap <= 0) return fill(t('save.catAvg'), { avg: short(c.avg) });
  return fill(t('save.catCanDrop'), { avg: short(c.avg), cap: short(c.cap) });
}

/** Paso 3: what was created. */
function Done({ plan, d }: { plan: SavingsPlan; d: PlanDraftState }) {
  const { t, language } = useLanguage();
  const end = fullDate(plan.endDate, language);
  const months = Math.max(1, d.plan.goalMonths ?? 1);
  const sub = plan.mode === 'goal'
    ? fill(t('save.doneSubGoal'), { goal: plan.goalName || t('save.yourGoal'), amount: money(plan.goalAmount ?? 0), end })
    : fill(t('save.doneSubMonthly'), {
      amount: money(plan.monthlyTarget),
      period: plan.untilGoal ? fill(t(months === 1 ? 'save.untilGoalMonthsOne' : 'save.untilGoalMonths'), { n: months }) : durationText(t, plan.unit, plan.n),
      end,
    });
  const goalCat = plan.goalCategoryId ? catOf(d, plan.goalCategoryId) : null;
  const rows = [
    ...plan.cuts.map((c) => ({ ...catOf(d, c.categoryId), kind: 'limit' as const, amount: c.limit, id: c.categoryId })),
    ...(goalCat ? [{ ...goalCat, name: plan.mode === 'goal' && plan.goalName ? plan.goalName : goalCat.name, kind: 'goal' as const, amount: plan.mode === 'goal' && plan.goalAmount ? plan.goalAmount : plan.goalMonthly, id: 'goal' }] : []),
  ];
  return (
    <div>
      <div style={{ textAlign: 'center', padding: '30px 0 8px' }}>
        <span style={{
          width: 64, height: 64, borderRadius: 32, display: 'inline-grid', placeItems: 'center',
          background: 'color-mix(in srgb, var(--positive) 16%, transparent)', color: 'var(--positive-text)',
        }}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5l10 -10" /></svg>
        </span>
        <h1 style={{ margin: '14px 0 4px', fontSize: 26, fontWeight: 700, letterSpacing: '-.02em' }}>{t('save.doneTitle')}</h1>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>{sub}</p>
      </div>
      <div style={{ ...card, overflow: 'hidden', marginTop: 18 }}>
        {rows.map((r, i) => (
          <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderTop: i === 0 ? 'none' : '1px solid var(--line)' }}>
            <CategoryAvatar icon={r.icon} color={r.color} size={36} />
            <span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>{r.name}</span>
            <span style={{
              fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 8,
              background: r.kind === 'goal' ? 'color-mix(in srgb, var(--positive) 16%, transparent)' : 'var(--surface-sunken)',
              color: r.kind === 'goal' ? 'var(--positive-text)' : 'var(--text)',
            }}>
              {t(r.kind === 'goal' ? 'budgets.goal' : 'budgets.limit')}
            </span>
            <span className="figures" style={{ fontWeight: 700, fontSize: 14, width: 70, textAlign: 'right' }}>{short(r.amount)}</span>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', margin: '10px 4px 0', lineHeight: 1.45 }}>{t('save.doneNote')}</div>
    </div>
  );
}

export function DeleteConfirm({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const { t } = useLanguage();
  const ref = useDialogo(onCancel);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={t('save.deleteQuestion')}
      onClick={onCancel}
      style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'color-mix(in srgb, black 55%, transparent)', display: 'grid', placeItems: 'center', padding: 20 }}
    >
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 400, background: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: 22, padding: 22, textAlign: 'center' }}>
        <span style={{ width: 52, height: 52, borderRadius: 26, display: 'inline-grid', placeItems: 'center', background: 'color-mix(in srgb, var(--danger) 14%, transparent)', color: 'var(--danger-text)' }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 7l16 0 M10 11l0 6 M14 11l0 6 M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12 M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3" />
          </svg>
        </span>
        <h2 style={{ fontSize: 19, fontWeight: 700, margin: '10px 0 0' }}>{t('save.deleteQuestion')}</h2>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: '6px 0 0', lineHeight: 1.45 }}>{t('save.deleteBody')}</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 18 }}>
          <button type="button" onClick={onCancel} style={{ height: 46, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none', fontWeight: 600, fontSize: 14, cursor: 'pointer', color: 'var(--text)' }}>
            {t('action.cancel')}
          </button>
          <button type="button" onClick={onConfirm} style={{ height: 46, borderRadius: 14, border: 'none', background: 'var(--danger)', color: 'var(--on-accent)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
            {t('save.delete')}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The phone chat screen: it fills what's visible, so with the keyboard open the
 * input sits right above it. iOS draws the keyboard and its ✓ bar see-through,
 * so a backdrop covers the whole screen and beyond, and nothing behind shows.
 */
function ViewportOverlay({ label, children }: { label: string; children: ReactNode }) {
  const box = useVisualViewport();
  return (
    <>
      <div aria-hidden data-testid="ai-backdrop" style={{ position: 'fixed', left: 0, right: 0, top: '-100vh', bottom: '-100vh', zIndex: 45, background: 'var(--paper)' }} />
      <div role="region" aria-label={label} style={{
        position: 'fixed', left: 0, right: 0, zIndex: 45, background: 'var(--paper)', display: 'flex', flexDirection: 'column',
        ...(box ? { top: box.top, height: box.height } : { top: 0, bottom: 0 }),
        padding: `calc(var(--safe-top) + 12px) 20px ${box?.keyboard ? '8px' : 'calc(var(--safe-bottom) + 14px)'}`,
      }}>
        {children}
      </div>
    </>
  );
}
