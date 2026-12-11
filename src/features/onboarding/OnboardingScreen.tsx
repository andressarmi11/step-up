import { PayShiftPicker } from '@/features/settings/PayShiftPicker';
import type { PayDayShift } from '@/domain/holidays';
import { useState } from 'react';
import { localRepository } from '@/data/local/localRepository';
import { db } from '@/data/db';
import { CURRENCIES, currencySample, safeDisplayNames } from '@/domain/money/currencies';
import { DEFAULT_CATEGORIES } from '@/domain/seed/defaultCategories';
import { setMoneyLocale, groupTyped, symbolOf } from '@/domain/money/format';
import { savePayRules } from './payRules';
import { haptic } from '@/lib/haptic';
import { requestSync } from '@/data/sync/useCloudSync';
import type { HomeView, Settings } from '@/domain/types';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { HomeViewPicker } from '@/features/settings/HomeViewSheet';
import { fill } from '@/lib/dateLabels';
import { categoryColor } from '@/domain/seed/categoryColor';
import { useLanguage } from '@/i18n/language';
import { requestTour } from '@/features/tour/tourFlag';

const STEPS = ['nombre', 'moneda', 'quincenas', 'pago', 'categorias', 'inicio'] as const;
type Step = typeof STEPS[number];

/**
 * Initial setup: six questions, one per screen.
 *
 * It only asks what changes how the app looks from the first second
 * (name, currency, pay-period days, how much comes in, categories, how
 * Inicio shows the movements). The pay
 * can be skipped: without it "Puedes gastar hoy" stays empty (P-1). Everything else has a
 * reasonable default and gets changed later in Settings — a long
 * questionnaire before being able to use anything is the fastest way to
 * make someone close the app.
 */
export function OnboardingScreen({ settings }: { settings: Settings }) {
  const { language, t } = useLanguage();
  const currencyNames = language === 'en' ? safeDisplayNames() : null;
  const [step, setPaso] = useState(0);
  const [name, setNombre] = useState(settings.displayName);
  const [moneda, setMoneda] = useState(settings.currency);
  // The LENGTH of this list is the mode: one = you get paid once a month, two =
  // biweekly. There's no separate field that could contradict it.
  const [payDays, setDias] = useState<number[]>(settings.payDays);
  const [payDayShift, setPayDayShift] = useState<PayDayShift>(settings.payDayShift ?? 'same');
  const [chosen, setElegidas] = useState<Set<string>>(() => new Set(DEFAULT_CATEGORIES.map((c) => c.id)));
  const [saving, setGuardando] = useState(false);
  // What comes in each pay, as typed (digits only). Empty = skipped.
  const [pay, setPay] = useState('');
  // How Inicio shows the movements (1.36.0). Resumen unless they pick another.
  const [homeView, setHomeView] = useState<HomeView>(settings.homeView ?? 'summary');

  const currentStep: Step = STEPS[step] ?? 'nombre';
  const chosenCurrency = CURRENCIES.find((c) => c.code === moneda) ?? CURRENCIES[0]!;

  const canContinue =
    currentStep === 'nombre' ? name.trim().length > 0
    : currentStep === 'categorias' ? chosen.size > 0
    : true;

  async function finish() {
    setGuardando(true);
    // Before saving: saving swaps this screen for Inicio, which reads it.
    requestTour();
    try {
      await localRepository.saveSettings({
        ...settings,
        displayName: name.trim(),
        currency: chosenCurrency.code,
        locale: chosenCurrency.locale,
        payDays: payDays,
        payDayShift,
        homeView,
        onboardedAt: new Date().toISOString(),
      });
      // Categories are already seeded: the ones not chosen get removed.
      // Via deleteCategory and not db.categories.delete, so the deletion
      // leaves a tombstone and travels to the other devices.
      const all = await db.categories.toArray();
      for (const c of all) {
        if (!chosen.has(c.id)) await localRepository.deleteCategory(c.id);
      }
      setMoneyLocale(chosenCurrency.locale, chosenCurrency.code);
      await savePayRules(Number(pay || 0), { payDays, payDayShift }, t('onboarding.payConcept'));
      haptic('medium');
      // Push NOW. Automatic sync already did its push on entry, i.e. before
      // this settings object existed; if we wait for the next one, just
      // closing the tab is enough for it to never reach the cloud and the
      // next device to ask everything again.
      requestSync();
    } finally {
      setGuardando(false);
    }
  }

  function next() {
    haptic('light');
    if (step < STEPS.length - 1) setPaso(step + 1);
    else void finish();
  }

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', padding: 'calc(var(--safe-top) + 24px) var(--gap-l) calc(var(--safe-bottom) + 20px)' }}>
      <div style={{ width: '100%', maxWidth: 480, margin: '0 auto', flex: 1, display: 'flex', flexDirection: 'column' }}>

        <div style={{ display: 'flex', gap: 6, marginBottom: 28 }} aria-hidden>
          {STEPS.map((p, i) => (
            <span
              key={p}
              style={{
                flex: 1, height: 4, borderRadius: 2,
                background: i <= step ? 'var(--q10)' : 'var(--line)',
                transition: 'background var(--dur-med) var(--ease-spring-out)',
              }}
            />
          ))}
        </div>

        <div style={{ flex: 1 }}>
          {currentStep === 'nombre' && (
            <Question title={t('onboarding.nameQuestion')} help={t('onboarding.nameHelp')}>
              <input
                autoFocus value={name} onChange={(e) => setNombre(e.target.value)}
                placeholder={t('settings.yourName')} aria-label={t('settings.yourName')} maxLength={40}
                onKeyDown={(e) => { if (e.key === 'Enter' && canContinue) next(); }}
                style={{
                  width: '100%', minHeight: 52, padding: '0 16px', borderRadius: 14,
                  border: 'none', background: 'var(--surface)',
                  color: 'var(--text)', fontSize: 'var(--fs-17)',
                }}
              />
            </Question>
          )}

          {currentStep === 'moneda' && (
            <Question title={t('onboarding.currencyQuestion')} help={t('onboarding.currencyHelp')}>
              <div style={GROUP}>
                {CURRENCIES.map((c, i) => (
                  <button
                    key={c.code} type="button"
                    onClick={() => { haptic('light'); setMoneda(c.code); }}
                    aria-pressed={moneda === c.code}
                    style={optionStyle(i > 0)}
                  >
                    <span style={{ flex: 1, textAlign: 'left' }}>
                      <span style={{ display: 'block', fontWeight: 600 }}>{currencyNames?.of(c.code) ?? c.label}</span>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{c.code}</span>
                    </span>
                    <span className="figures" style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>{currencySample(c)}</span>
                    <Radio on={moneda === c.code} />
                  </button>
                ))}
              </div>
            </Question>
          )}

          {currentStep === 'quincenas' && (
            <Question
              title={t('onboarding.payQuestion')}
              help={t('onboarding.payHelp')}
            >
              <div style={{ ...GROUP, marginBottom: 20 }}>
                <PayOption
                  title={t('settings.twiceAMonth')}
                  detalle={t('onboarding.biweeklyDetail')}
                  isActive={payDays.length > 1}
                  onClick={() => setDias((d) => (d.length > 1 ? d : [10, 25]))}
                />
                <PayOption
                  title={t('settings.onceAMonth')}
                  detalle={t('onboarding.monthlyDetail')}
                  isActive={payDays.length === 1}
                  divider
                  // Starts on day 1, the calendar month. Keeping the
                  // first pay-period day (10 by default) would shift the month
                  // without the user having asked for it: "once a month" almost
                  // always means "the normal month". If they get paid on another day, they
                  // change it right below.
                  onClick={() => setDias((d) => (d.length === 1 ? d : [1]))}
                />
              </div>

              {payDays.length > 1 ? (
                <>
                  <div style={{ display: 'flex', gap: 12 }}>
                    <DayInput label={t('onboarding.firstPayment')} value={payDays[0] ?? 10} onChange={(v) => setDias([v, payDays[1] ?? 25])} />
                    <DayInput label={t('onboarding.secondPayment')} value={payDays[1] ?? 25} onChange={(v) => setDias([payDays[0] ?? 10, v])} />
                  </div>
                  <p style={{ marginTop: 16, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                    {t('onboarding.wouldBe')
                      .replace('{a}', String(Math.min(...payDays)))
                      .replace('{b}', String(Math.max(...payDays)))}
                  </p>
                </>
              ) : (
                <>
                  <DayInput label={t('onboarding.payDay')} value={payDays[0] ?? 1} onChange={(v) => setDias([v])} />
                  <p style={{ marginTop: 16, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                    {payDays[0] === 1
                      ? t('onboarding.monthCalendar')
                      : t('onboarding.monthFromTo')
                          .replace('{a}', String(payDays[0]))
                          .replace('{b}', String((payDays[0] ?? 1) - 1))}
                  </p>
                </>
              )}
              <div style={{ marginTop: 20 }}>
                <PayShiftPicker value={payDayShift} onChange={setPayDayShift} />
              </div>
            </Question>
          )}

          {currentStep === 'pago' && (
            <Question
              title={t(payDays.length > 1 ? 'onboarding.amountQuestionBiweekly' : 'onboarding.amountQuestionMonthly')}
              help={t('onboarding.amountHelp')}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 56, padding: '0 16px', borderRadius: 14, background: 'var(--surface)' }}>
                <span aria-hidden style={{ fontSize: 'var(--fs-22)', fontWeight: 700, color: 'var(--text-faint)' }}>{symbolOf(chosenCurrency.code)}</span>
                <input
                  autoFocus
                  value={groupTyped(pay, chosenCurrency.code)}
                  onChange={(e) => setPay(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12))}
                  onKeyDown={(e) => { if (e.key === 'Enter') next(); }}
                  placeholder="0"
                  inputMode="numeric"
                  aria-label={t('onboarding.amountLabel')}
                  data-testid="onboarding-pay"
                  className="figures"
                  style={{ flex: 1, minWidth: 0, border: 'none', background: 'none', outline: 'none', color: 'var(--text)', fontSize: 'var(--fs-22)', fontWeight: 700 }}
                />
              </label>
              <p style={{ marginTop: 14, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>{t('onboarding.amountNote')}</p>
            </Question>
          )}

          {currentStep === 'categorias' && (
            <Question title={t('onboarding.categoriesQuestion')} help={t('onboarding.categoriesHelp')}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {DEFAULT_CATEGORIES.map((c) => {
                  const isActive = chosen.has(c.id);
                  return (
                    <button
                      key={c.id} type="button"
                      onClick={() => {
                        haptic('light');
                        setElegidas((prev) => {
                          const next = new Set(prev);
                          if (next.has(c.id)) next.delete(c.id); else next.add(c.id);
                          return next;
                        });
                      }}
                      aria-pressed={isActive}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        minHeight: 'var(--tap)', padding: '0 14px', borderRadius: 999,
                        border: `1.5px solid ${isActive ? categoryColor(c) : 'var(--line)'}`,
                        background: isActive ? `color-mix(in srgb, ${categoryColor(c)} 16%, var(--surface))` : 'var(--surface)',
                        color: isActive ? categoryColor(c) : 'var(--text-faint)',
                        fontSize: 'var(--text-base)', fontWeight: 600, cursor: 'pointer',
                      }}
                    >
                      <CategoryIcon icon={c.icon} size={17} />{c.name}
                    </button>
                  );
                })}
              </div>
              <p style={{ marginTop: 14, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                {fill(t('onboarding.nSelected'), { n: chosen.size, s: chosen.size === 1 ? '' : 's' })}
              </p>
            </Question>
          )}

          {currentStep === 'inicio' && (
            <Question title={t('home.viewQuestion')} help={t('home.viewChangeLater')}>
              <HomeViewPicker value={homeView} onChange={(v) => { haptic('light'); setHomeView(v); }} layout="list" />
            </Question>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
          {step > 0 && (
            <button type="button" onClick={() => setPaso(step - 1)} style={{ ...buttonStyle, flex: 'none', width: 100, background: 'var(--surface)', color: 'var(--text)' }}>
              {t('onboarding.back')}
            </button>
          )}
          <button type="button" onClick={next} disabled={!canContinue || saving} style={{ ...buttonStyle, opacity: canContinue ? 1 : 0.5 }}>
            {saving ? t('action.saving') : step === STEPS.length - 1 ? t('onboarding.start') : t('onboarding.next')}
          </button>
        </div>
      </div>
    </div>
  );
}

function Question({ title, help, children }: { title: string; help: string; children: React.ReactNode }) {
  return (
    <div>
      <h1 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, margin: '0 0 6px', letterSpacing: '-0.022em' }}>{title}</h1>
      <p style={{ margin: '0 0 22px', color: 'var(--text-muted)', fontSize: 'var(--text-base)', lineHeight: 'var(--lh-normal)' }}>{help}</p>
      {children}
    </div>
  );
}

/**
 * "Once a month" or "twice a month". It's asked this way, based on how the
 * person gets paid, and not with the bare words "monthly" and "biweekly": nobody
 * picks a grouping mode, they pick how they get paid.
 */
function PayOption({ title, detalle, isActive, onClick, divider = false }: {
  title: string; detalle: string; isActive: boolean; onClick: () => void; divider?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => { haptic('light'); onClick(); }}
      aria-pressed={isActive}
      style={{ ...optionStyle(divider), padding: '10px 16px' }}
    >
      <span style={{ flex: 1, textAlign: 'left' }}>
        <span style={{ display: 'block', fontSize: 'var(--text-base)' }}>{title}</span>
        <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 2 }}>
          {detalle}
        </span>
      </span>
      <Radio on={isActive} />
    </button>
  );
}

/** Esencial: the iOS round check at the right of the chosen row. */
function Radio({ on }: { on: boolean }) {
  return (
    <span aria-hidden style={{
      width: 22, height: 22, borderRadius: '50%', flex: 'none', display: 'grid', placeItems: 'center',
      border: on ? 'none' : '1.5px solid var(--line-strong)', background: on ? 'var(--q10)' : 'transparent', color: 'var(--on-accent)',
      transition: 'background var(--dur-fast) var(--ease-spring-out)',
    }}>
      {on && (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l5 5l10 -10" />
        </svg>
      )}
    </span>
  );
}

/** Esencial: options live in one white grouped card, rows split by a hairline. */
const GROUP: React.CSSProperties = { background: 'var(--surface)', borderRadius: 14, overflow: 'hidden' };

function DayInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label style={{ flex: 1 }}>
      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
        {label}
      </span>
      <input
        type="number" inputMode="numeric" min={1} max={31} value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(Math.min(31, Math.max(1, Math.trunc(n))));
        }}
        className="figures"
        style={{
          width: '100%', minHeight: 52, padding: '0 16px', borderRadius: 'var(--radius-m)',
          border: 'none', background: 'var(--surface)',
          color: 'var(--text)', fontSize: 'var(--fs-22)', fontWeight: 700, textAlign: 'center',
        }}
      />
    </label>
  );
}

function optionStyle(divider: boolean): React.CSSProperties {
  return {
    display: 'flex', alignItems: 'center', gap: 12, width: '100%',
    minHeight: 56, padding: '0 16px', border: 'none', borderRadius: 0,
    boxShadow: divider ? 'inset 0 1px 0 var(--line)' : undefined,
    background: 'var(--surface)',
    color: 'var(--text)', cursor: 'pointer', fontSize: 'var(--text-base)',
  };
}

const buttonStyle: React.CSSProperties = {
  flex: 1, minHeight: 52, borderRadius: 999, border: 'none',
  background: 'var(--action)', color: 'var(--on-action)', fontWeight: 700, fontSize: 'var(--fs-17)', cursor: 'pointer',
};
