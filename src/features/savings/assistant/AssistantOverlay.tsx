/**
 * Step up AI on the phone, full screen over the screen it was opened from
 * (Inicio's header button). The floating bubble over Análisis is gone (Root,
 * 2026-12-11: the AI lives in Inicio now). "Crear este plan" creates the plan
 * right there and the chat answers with a "Plan creado" card; "‹ Inicio"
 * closes it and leaves you where you were.
 */
import { useEffect, useState } from 'react';
import { Chevron } from '@/components/ui/Chevron';
import { useNavigate } from 'react-router-dom';
import { savePlan } from '@/data/local/savingsPlans';
import { useLanguage } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';
import { money } from '../text';
import { ViewportOverlay } from '../HelpMeSaveScreen';
import { usePlanDraft } from '../usePlanDraft';
import { AssistantChat, AssistantHeader, type UsePlan } from './AssistantChat';
import { useAssistant } from './useAssistant';

/** The chat, full screen. "Crear este plan" loads the card into a plan and saves it here. */
export function AssistantOverlay({ backLabel, onClose }: { backLabel: string; onClose: () => void }) {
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
          style={{ display: 'flex', alignItems: 'center', gap: 4, minHeight: 44, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', fontWeight: 500, cursor: 'pointer', padding: 0 }}
        >
          <Chevron dir="left" size={20} />{backLabel}
        </button>
      </div>
      <div style={{ flex: 'none', padding: '6px 0 4px' }}><AssistantHeader /></div>
      <AssistantChat a={a} desktop={false} onUsePlan={usePlan} creates onViewBudgets={() => navigate('/ajustes/presupuestos')} />
    </ViewportOverlay>
  );
}
