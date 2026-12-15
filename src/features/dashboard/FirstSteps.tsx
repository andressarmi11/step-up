import { IconCheck, IconChevronRight, IconListCheck } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { carriedFrom, isLoanTx } from '@/domain/types';
import { currencySymbol, groupTyped } from '@/domain/money/format';
import { savePayRules } from '@/features/onboarding/payRules';
import { useInboxContext } from '@/features/inbox/InboxProvider';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { IS_NATIVE } from '@/lib/native';

const HIDDEN_KEY = 'stepup.firstSteps.hidden';

function readHidden(): boolean {
  try { return localStorage.getItem(HIDDEN_KEY) === '1'; } catch { return false; }
}

/**
 * "Primeros pasos" on Inicio (audit 1.3.0, P-2): your pay, connect your bank,
 * your first movement. Each one ticks itself from what's in the app; the
 * card goes away when the three are done, or with Ocultar.
 */
export function FirstSteps() {
  const t = useT();
  const navigate = useNavigate();
  const inbox = useInboxContext();
  const [hidden, setHidden] = useState(readHidden);
  const [open, setOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [digits, setDigits] = useState('');
  const [saving, setSaving] = useState(false);

  const state = useLiveQuery(async () => {
    const rules = await db.recurringRules.filter((r) => r.type === 'income' && r.isActive).count();
    let pay = rules > 0;
    let bank = false;
    let first = false;
    await db.transactions.each((tx) => {
      if (tx.source === 'sms' || tx.source === 'atajo') bank = true;
      if (carriedFrom(tx) !== null || tx.sharedKind || isLoanTx(tx) || tx.recurringRuleId) return;
      first = true;
      if (tx.type === 'income') pay = true;
    });
    return { pay, bank, first };
  }, []);

  if (hidden || !state) return null;
  const bank = state.bank || inbox.items.length > 0;
  const steps = [state.pay, bank, state.first];
  const doneCount = steps.filter(Boolean).length;
  if (doneCount === steps.length) return null;

  function hide() {
    try { localStorage.setItem(HIDDEN_KEY, '1'); } catch { /* only for this visit */ }
    setHidden(true);
  }

  async function savePay() {
    const amount = Number(digits);
    if (!amount || saving) return;
    setSaving(true);
    try {
      await savePayRules(amount, await localRepository.getSettings(), t('onboarding.payConcept'));
      haptic('medium');
      setPayOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section data-testid="first-steps" aria-label={t('firstSteps.title')} style={{ background: 'var(--surface)', borderRadius: 'var(--radius-card)', overflow: 'hidden' }}>
      {/* Prototype: an aviso is one row; the three steps open under it. */}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="row-hover"
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 64, border: 'none', background: 'var(--surface)', color: 'var(--text)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
      >
        <span aria-hidden style={{ width: 40, height: 40, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)', color: 'var(--text-muted)' }}>
          <IconListCheck size={20} stroke={1.8} />
        </span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500 }}>{t('firstSteps.title')}</span>
          <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{fill(t('firstSteps.progress'), { n: doneCount })}</span>
        </span>
        <IconChevronRight size={16} stroke={2} aria-hidden style={{ flex: 'none', color: 'var(--text-muted)', transform: open ? 'rotate(90deg)' : 'none', transition: 'transform var(--dur-fast)' }} />
      </button>
      {open && (<>
      <Step done={state.pay} title={t('firstSteps.pay')} detail={t('firstSteps.payDetail')} onClick={() => setPayOpen((o) => !o)} />
      {payOpen && !state.pay && (
        <div style={{ display: 'flex', gap: 8, padding: '0 16px 12px 54px' }}>
          <label style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 12px', borderRadius: 14, background: 'var(--surface-sunken)' }}>
            <span aria-hidden style={{ fontWeight: 600, color: 'var(--text-faint)' }}>{currencySymbol()}</span>
            <input
              autoFocus
              value={groupTyped(digits)}
              onChange={(e) => setDigits(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12))}
              onKeyDown={(e) => { if (e.key === 'Enter') void savePay(); }}
              inputMode="numeric"
              placeholder="0"
              aria-label={t('onboarding.amountLabel')}
              className="figures"
              style={{ flex: 1, minWidth: 0, border: 'none', background: 'none', outline: 'none', color: 'var(--text)', fontSize: 'var(--fs-17)', fontWeight: 600 }}
            />
          </label>
          <button
            type="button"
            onClick={() => void savePay()}
            disabled={!Number(digits) || saving}
            style={{ minHeight: 44, padding: '0 16px', borderRadius: 999, border: 'none', background: 'var(--action)', color: 'var(--on-action)', fontWeight: 600, cursor: 'pointer', opacity: Number(digits) ? 1 : 0.5 }}
          >
            {t('action.save')}
          </button>
        </div>
      )}
      <Step
        done={bank}
        title={t('firstSteps.bank')}
        detail={t(IS_NATIVE && /android/i.test(navigator.userAgent) ? 'firstSteps.bankDetailAndroid' : 'firstSteps.bankDetail')}
        onClick={() => navigate('/ajustes/atajos')}
      />
      <Step done={state.first} title={t('firstSteps.first')} detail={t('firstSteps.firstDetail')} onClick={() => navigate('/movimientos?nuevo=1')} />
      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0 16px 4px' }}>
        <button type="button" onClick={hide} style={{ minHeight: 44, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-15)', cursor: 'pointer', padding: 0 }}>
          {t('firstSteps.hide')}
        </button>
      </div>
      </>)}
    </section>
  );
}

function Step({ done, title, detail, onClick }: { done: boolean; title: string; detail: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={done ? undefined : onClick}
      disabled={done}
      aria-pressed={done}
      className="row-hover"
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '9px 16px', minHeight: 56,
        border: 'none', background: 'var(--surface)', color: 'var(--text)', font: 'inherit', cursor: done ? 'default' : 'pointer',
      }}
    >
      <span aria-hidden style={{
        width: 26, height: 26, borderRadius: '50%', flex: 'none', display: 'grid', placeItems: 'center',
        border: done ? 'none' : '1.5px solid var(--line-strong)', background: done ? 'var(--positive)' : 'transparent', color: 'var(--knob)',
      }}>
        {done && <IconCheck size={15} stroke={3} />}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 'var(--fs-17)', textDecoration: done ? 'line-through' : 'none', color: done ? 'var(--text-muted)' : 'var(--text)' }}>{title}</span>
        {!done && <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 1 }}>{detail}</span>}
      </span>
      {!done && <IconChevronRight size={18} stroke={2} aria-hidden style={{ color: 'var(--text-faint)', flex: 'none' }} />}
    </button>
  );
}
