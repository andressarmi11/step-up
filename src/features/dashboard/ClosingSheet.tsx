import { feedbackHref } from '@/lib/feedback';
import { useMemo, useState } from 'react';
import { IconX } from '@tabler/icons-react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { showToast } from '@/components/ui/Toast';
import { CategoryAvatar } from '@/components/ui/CategoryIcon';
import { localRepository } from '@/data/local/localRepository';
import { usePocketEntries } from '@/features/pockets/PocketsSheet';
import { formatMoney } from '@/domain/money/format';
import { type PeriodClosing } from '@/domain/period/closing';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import { SAVINGS_CATEGORY_ID, type Category, type Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { runSafe } from '@/lib/runSafe';
import { nowISO, todayISO } from '@/lib/todayISO';
import { setDone, monthly } from './PeriodClosing';

/** The three-step recap sheet, in its own chunk: it opens once a period (audit FE-10). */
export function ClosingSheet({ closing, name, payDays, categories, onEditCarry, onClose }: {
  closing: PeriodClosing;
  /** "Quincena del 10" / "Octubre" */
  name: string;
  payDays: number[];
  categories: readonly Category[];
  /** Opens the Saldo a favor this period left in its form, to type another amount; absent until the app writes it. */
  onEditCarry?: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const { entries } = usePocketEntries();
  const [step, setStep] = useState(0);
  const [pocketKey, setPocketKey] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const isMonthly = monthly(payDays);
  const { leftover, changePct, top, spent } = closing;
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  // Defaults to a pocket called Emergencias (the mockup's), else the first one.
  const fallback = entries.find((e) => e.id && /emergenc/i.test(e.name)) ?? entries[0];
  const chosen = entries.find((e) => e.id === pocketKey) ?? fallback;
  const chosenName = entries.length === 1 ? t('home.mySavings') : chosen?.name ?? '';
  const prev = t(isMonthly ? 'closing.prevMonth' : 'closing.prevFortnight');
  const compare = changePct === null ? null
    : changePct === 0 ? fill(t('closing.same'), { prev })
      // "203 % más" scares without saying much when the one before was small.
      : changePct >= 100 ? fill(t('closing.double'), { prev })
        : fill(t(changePct < 0 ? 'closing.less' : 'closing.more'), { pct: String(Math.abs(changePct)), prev });
  const steps = ['closing.stepSummary', 'closing.stepWhere', 'closing.stepDecide'] as const;
  const maxTop = top[0]?.amount ?? 1;

  async function move() {
    if (busy || leftover <= 0) return;
    setBusy(true);
    haptic('medium');
    const now = nowISO();
    const today = todayISO();
    const row: Transaction = {
      id: crypto.randomUUID(), type: 'expense', concept: t('closing.concept'), amount: leftover,
      // Inside the period it closes: its Saldo a favor goes down by as much (carry.ts).
      date: today < closing.end ? today : closing.end,
      categoryId: SAVINGS_CATEGORY_ID, paymentMethodId: null, status: 'paid', quincenaKey: null,
      ...(chosen?.id ? { pocketId: chosen.id } : {}),
      createdAt: now, updatedAt: now,
    };
    const saved = await runSafe(async () => { await localRepository.saveTransaction(row); return true; });
    setBusy(false);
    if (!saved) return;
    setDone(closing.key);
    showToast(fill(t('closing.toast'), { amount: formatMoney(leftover), name: chosenName }), () => {
      void runSafe(async () => { await localRepository.deleteTransaction(row.id); return true; });
    });
    onClose();
  }

  function keep() {
    setDone(closing.key);
    onClose();
  }

  const label = closing.endsToday ? 'closing.endsToday' : isMonthly ? 'closing.closedMonth' : 'closing.closed';
  const card: React.CSSProperties = { marginTop: 14, padding: 16, borderRadius: 20, border: '1px solid var(--line)', background: 'var(--surface)' };

  return (
    <Sheet label={t('closing.dialog')} onClose={onClose} maxHeight="92%">
      {/* Neutral, like Inicio's header: the solid blue card looked like nothing else (design review 2026-11-10). */}
      <div data-testid="closing-sheet" style={{ padding: '2px 2px 6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 'var(--fs-15)', fontWeight: 600 }}>{t(steps[step]!)}</span>
          <button type="button" onClick={onClose} aria-label={t('closing.done')} style={{ display: 'grid', placeItems: 'center', width: 32, height: 32, borderRadius: 999, background: 'var(--surface-sunken)', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}>
            <IconX size={16} stroke={2} aria-hidden />
          </button>
        </div>
        <div style={{ display: 'flex', gap: 5, marginTop: 10 }}>
          {steps.map((s, i) => (
            <button
              key={s}
              type="button"
              aria-label={t(s)}
              aria-current={i === step ? 'step' : undefined}
              onClick={() => setStep(i)}
              style={{ flex: 1, height: 4, padding: 0, border: 'none', borderRadius: 2, cursor: 'pointer', background: i <= step ? 'var(--q10)' : 'var(--line-strong)' }}
            />
          ))}
        </div>
        <div style={{ textAlign: 'center', padding: '18px 0 4px' }}>
          <p style={{ margin: 0, fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{fill(t(label), { name })}</p>
          <h2 style={{ margin: '6px 0 0', fontSize: 'var(--fs-15)', fontWeight: 400, color: 'var(--text-muted)' }}>
            {t(leftover >= 0 ? 'closing.left' : 'closing.short')}
            <span className="figures" style={{ display: 'block', marginTop: 2, fontSize: 'var(--fs-34)', fontWeight: 600, lineHeight: 1.15, letterSpacing: '-0.03em', color: leftover >= 0 ? 'var(--positive-text)' : 'var(--danger-text)' }}>
              {formatMoney(Math.abs(leftover))}
            </span>
          </h2>
          {compare && <p data-testid="closing-compare" style={{ margin: '8px 0 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{compare}</p>}
        </div>
      </div>

      {step === 0 && (
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-15)' }}>
            <span>{t('closing.spent')}</span>
            <span className="figures" style={{ fontWeight: 600 }}>{formatMoney(spent)}</span>
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 'var(--fs-15)', lineHeight: 1.45, color: 'var(--text-muted)' }}>
            {leftover > 0 ? t('closing.good') : t(isMonthly ? 'closing.tightMonth' : 'closing.tightFortnight')}
          </p>
        </div>
      )}

      {step === 1 && (
        <div style={card} data-testid="closing-top">
          <h3 style={{ margin: 0, fontSize: 'var(--fs-17)', fontWeight: 600 }}>{t('closing.where')}</h3>
          {top.length === 0 && (
            <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>
              {fill(t('closing.whereNone'), { period: t(isMonthly ? 'today.periodMonth' : 'today.periodFortnight') })}
            </p>
          )}
          {top.map((row, i) => {
            const cat = row.categoryId ? byId.get(row.categoryId) : undefined;
            const color = cat ? categoryColor(cat) : UNCATEGORIZED_COLOR;
            return (
              <div key={row.categoryId ?? 'none'} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: i < top.length - 1 ? '1px solid var(--line)' : 'none' }}>
                <CategoryAvatar icon={cat?.icon ?? 'other'} color={color} size={38} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 'var(--fs-15)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat?.name ?? t('analytics.noCategory')}</span>
                  <span aria-hidden style={{ display: 'block', marginTop: 6, height: 6, borderRadius: 3, background: 'var(--paper)' }}>
                    <span style={{ display: 'block', height: 6, borderRadius: 3, width: `${Math.max(4, (row.amount / maxTop) * 100)}%`, background: color }} />
                  </span>
                </span>
                <span className="figures" style={{ fontWeight: 600 }}>{formatMoney(row.amount)}</span>
              </div>
            );
          })}
        </div>
      )}

      {step === 2 && (
        <div style={card}>
          {leftover > 0 ? (<>
            <h3 className="figures" style={{ margin: 0, fontSize: 'var(--fs-17)', fontWeight: 600 }}>{fill(t('closing.what'), { amount: formatMoney(leftover) })}</h3>
            <Button full onClick={keep} style={{ marginTop: 14 }}>{t('closing.keep')}</Button>
            {onEditCarry && (
              <button
                type="button"
                data-testid="closing-edit-carry"
                onClick={() => { setDone(closing.key); onClose(); onEditCarry(); }}
                style={{ display: 'block', width: '100%', minHeight: 44, marginTop: 4, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-15)', fontWeight: 500, cursor: 'pointer' }}
              >
                {t('closing.editCarry')}
              </button>
            )}
            <p style={{ margin: '18px 0 0', fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--text-muted)' }}>{t('closing.orPocket')}</p>
            {entries.length > 2 && (
              <div role="group" aria-label={t('closing.pocket')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {entries.filter((e) => e.id).map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={e.id === chosen?.id}
                    onClick={() => setPocketKey(e.id)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontSize: 'var(--fs-15)',
                      border: `1px solid ${e.id === chosen?.id ? 'var(--q10)' : 'var(--line)'}`, color: 'var(--text)',
                      background: e.id === chosen?.id ? 'color-mix(in srgb, var(--q10) 10%, var(--surface))' : 'var(--surface)',
                    }}
                  >
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: e.color }} />{e.name}
                  </button>
                ))}
              </div>
            )}
            <Button full variant="secondary" data-testid="closing-move" onClick={() => void move()} disabled={busy} style={{ marginTop: 10 }}>
              {fill(t('closing.move'), { name: chosenName })}
            </Button>
          </>) : (<>
            <p style={{ margin: 0, fontSize: 'var(--fs-15)', lineHeight: 1.45 }}>{t('closing.nothing')}</p>
            <button
              type="button"
              onClick={keep}
              style={{ width: '100%', marginTop: 14, height: 52, borderRadius: 14, border: 'none', fontSize: 'var(--fs-17)', fontWeight: 600, background: 'var(--action)', color: 'var(--on-action)', cursor: 'pointer' }}
            >
              {t('closing.done')}
            </button>
          </>)}
        </div>
      )}

      {step === 2 && (
        // Escríbenos (propuesta 8): the one question that tells Root what the period lacked.
        <a
          data-testid="closing-feedback"
          href={feedbackHref(t('feedback.subject'), t('feedback.closingQuestion'), t('closing.feedbackScreen'), { version: t('feedback.version'), platform: t('feedback.platform'), screen: t('feedback.screen') })}
          style={{ display: 'block', textAlign: 'center', marginTop: 12, minHeight: 44, lineHeight: '44px', color: 'var(--q10-text)', fontSize: 'var(--fs-15)', fontWeight: 500, textDecoration: 'none' }}
        >
          {t('feedback.closingLink')}
        </a>
      )}

      {step < 2 && (
        <button
          type="button"
          onClick={() => setStep((s) => s + 1)}
          style={{ width: '100%', marginTop: 14, height: 52, borderRadius: 14, border: 'none', fontSize: 'var(--fs-17)', fontWeight: 600, background: 'var(--action)', color: 'var(--on-action)', cursor: 'pointer' }}
        >
          {t('closing.next')}
        </button>
      )}
    </Sheet>
  );
}

