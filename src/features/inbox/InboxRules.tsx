import { IconWand } from '@tabler/icons-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { MethodPicker } from '@/components/ui/MethodPicker';
import { Sheet } from '@/components/ui/Sheet';
import { SheetFormHeader, SheetSave } from '@/components/ui/SheetHeader';
import type { InboxRule } from '@/data/supabase/inboxRules';
import { canRemember, ruleFor, ruleMerchant } from '@/domain/nlp/merchant';
import { categoryColor } from '@/domain/seed/categoryColor';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import type { Draft } from './review';
import type { InboxReview } from './useInboxReview';

/**
 * Reglas del Buzón (ideas 2026-12-14, idea 3; /mnt/project-files/reglas-buzon):
 * "si el comercio dice RAPPI, es Domicilios con la Visa", and optionally
 * "Anotar sin preguntar". The sheet that makes or edits one, the link that
 * opens it from an entry, and "Tus reglas" under Por revisar.
 */

/** "Crear regla para RAPPI" (or "Editar la regla") under an expense's actions. */
export function RuleLink({ review, d, onOpen }: { review: InboxReview; d: Draft; onOpen: () => void }) {
  const t = useT();
  if (d.type !== 'expense' || !canRemember(d.concept)) return null;
  const label = d.rule ? fill(t('inboxRules.editFor'), { merchant: d.rule.merchant.toUpperCase() })
    : fill(t('inboxRules.createFor'), { merchant: ruleMerchant(d.concept).toUpperCase() });
  return (
    <button
      type="button"
      data-testid="inbox-rule-link"
      onClick={onOpen}
      disabled={review.busy}
      style={{
        width: '100%', marginTop: 10, minHeight: 'var(--tap)', border: 'none', background: 'none', cursor: 'pointer',
        color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
      }}
    >
      <IconWand size={16} stroke={2} aria-hidden />{label}
    </button>
  );
}

/** "Ya anotaste 9 como Domicilios · Crear regla", under a row of Por revisar. */
export function RuleSuggestion({ review, d, onCreate }: { review: InboxReview; d: Draft; onCreate: () => void }) {
  const t = useT();
  const s = review.suggestion(d);
  if (!s) return null;
  const cat = review.categories.find((c) => c.id === s.categoryId);
  if (!cat) return null;
  return (
    <div data-testid="inbox-rule-suggestion" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 6px 10px 52px', marginTop: -4 }}>
      <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.35 }}>
        {fill(t('inboxRules.already'), { n: s.n, category: cat.name })}
      </span>
      <button
        type="button"
        onClick={onCreate}
        className="hit"
        style={{
          flex: 'none', height: 28, padding: '0 12px', borderRadius: 999, border: 'none', cursor: 'pointer',
          background: 'var(--q10-soft)', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-12)',
        }}
      >
        {t('inboxRules.create')}
      </button>
    </div>
  );
}

/** "Tus reglas": each rule with what it fills and how many times it was used. */
export function RulesSection({ review, onEdit }: { review: InboxReview; onEdit: (r: InboxRule) => void }) {
  const t = useT();
  if (review.rules.length === 0) return null;
  return (
    <section data-testid="inbox-rules" style={{ marginTop: 22 }}>
      <h3 style={{ margin: '0 4px 6px', fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--text-muted)' }}>{t('inboxRules.title')}</h3>
      <div style={{ background: 'var(--surface-sunken)', borderRadius: 14, overflow: 'hidden' }}>
        {review.rules.map((r, i) => {
          const cat = review.categories.find((c) => c.id === r.categoryId);
          const method = review.methods.find((m) => m.id === r.paymentMethodId);
          const broken = (!!r.categoryId && (!cat || cat.isArchived)) || (!!r.paymentMethodId && !method);
          const parts = [cat?.name, method?.name, r.auto ? t('inboxRules.autoShort') : null].filter(Boolean);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onEdit(r)}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', minHeight: 58,
                border: 'none', borderTop: i ? '0.5px solid var(--line)' : 'none', background: 'none', cursor: 'pointer',
                textAlign: 'left', color: 'var(--text)', fontFamily: 'inherit',
              }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 500, overflowWrap: 'anywhere' }}>{r.merchant.toUpperCase()}</span>
                <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: broken ? 'var(--danger-text)' : 'var(--text-muted)', lineHeight: 1.35 }}>
                  {broken ? t('inboxRules.broken') : parts.join(' · ') || t('inboxRules.nothing')}
                </span>
              </span>
              <span className="figures" style={{ flex: 'none', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
                {fill(t(r.hits === 1 ? 'inboxRules.timesOne' : 'inboxRules.times'), { n: r.hits })}
              </span>
            </button>
          );
        })}
      </div>
      <p style={{ margin: '8px 4px 0', fontSize: 'var(--fs-12)', color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('inboxRules.note')}</p>
    </section>
  );
}

/**
 * Nueva regla / Editar regla. From an entry it starts with that entry's
 * merchant, category and method. Saving with "Anotar sin preguntar" also
 * records the entry it was made from (the person is looking at it); others
 * waiting stay for the person, only new SMS go on their own (mesa C2).
 */
export function RuleSheet({ review, d, rule, onClose }: {
  review: InboxReview;
  d?: Draft | null;
  rule?: InboxRule | null;
  onClose: () => void;
}) {
  const t = useT();
  const existing = rule ?? d?.rule ?? null;
  const [merchant, setMerchant] = useState(existing?.merchant ?? (d ? ruleMerchant(d.concept) : ''));
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? d?.categoryId ?? null);
  const [methodId, setMethodId] = useState<string | null>(existing?.paymentMethodId ?? d?.paymentMethodId ?? null);
  const [auto, setAuto] = useState(existing?.auto ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const key = ruleMerchant(merchant);
  const valid = key.length >= 3 && canRemember(key) && (categoryId !== null || methodId !== null);
  const cats = review.categories.filter((c) => !c.isArchived && c.kind !== 'income');
  // How many of what's waiting it fills: the preview the council asked for.
  const fills = useMemo(() => (key.length >= 3
    ? review.items.filter((x) => x.type === 'expense' && ruleFor(x.concept, [{ merchant: key }])).length
    : 0), [review.items, key]);

  async function save() {
    if (!valid || saving) return;
    setSaving(true);
    setError('');
    try {
      const saved = await review.createRule({ merchant: key, categoryId, paymentMethodId: methodId, auto });
      // A renamed rule replaces the old one.
      if (existing && existing.merchant !== key) await review.deleteRule(existing.id);
      onClose();
      if (auto && d && !existing) {
        const filled: Draft = { ...d, rule: saved, categoryId: categoryId ?? d.categoryId, paymentMethodId: methodId ?? d.paymentMethodId };
        if (review.canAcceptItem(filled)) review.accept(filled);
      }
    } catch {
      setError(t('inboxRules.failed'));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!existing) return;
    const yes = await confirmAction({
      tone: 'neg', icon: '!', iconTone: 'q25',
      title: fill(t('inboxRules.deleteTitle'), { merchant: existing.merchant.toUpperCase() }),
      body: t('inboxRules.deleteBody'),
      confirmLabel: t('inboxRules.delete'),
    });
    if (!yes) return;
    try {
      await review.deleteRule(existing.id);
      onClose();
    } catch {
      setError(t('inboxRules.failed'));
    }
  }

  const label: CSSProperties = { display: 'block', margin: '16px 4px 6px', fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--text-muted)' };
  return (
    <Sheet label={t(existing ? 'inboxRules.editTitle' : 'inboxRules.newTitle')} onClose={onClose} zIndex={70}>
      <SheetFormHeader title={t(existing ? 'inboxRules.editTitle' : 'inboxRules.newTitle')} onCancel={onClose} />
      {d && (
        <p style={{ margin: '14px 0 0', padding: '10px 12px', borderRadius: 14, background: 'var(--surface-sunken)', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
          {d.entry.text}
        </p>
      )}
      <label htmlFor="rule-merchant" style={label}>{t('inboxRules.ifSays')}</label>
      <input
        id="rule-merchant"
        data-testid="rule-merchant"
        value={merchant}
        onChange={(e) => setMerchant(e.target.value)}
        maxLength={60}
        autoCapitalize="characters"
        autoComplete="off"
        style={{
          width: '100%', boxSizing: 'border-box', height: 48, padding: '0 14px', borderRadius: 14,
          border: '1px solid var(--line-strong)', background: 'var(--surface)', color: 'var(--text)',
          fontSize: 'var(--fs-17)', fontFamily: 'inherit', textTransform: 'uppercase',
        }}
      />
      {merchant.trim() !== '' && !valid && key.length > 0 && (key.length < 3 || !canRemember(key)) && (
        <p role="alert" style={{ margin: '6px 4px 0', fontSize: 'var(--fs-12)', color: 'var(--danger-text)' }}>{t('inboxRules.tooGeneric')}</p>
      )}

      <span style={label}>{t('form.category')}</span>
      <div role="group" aria-label={t('form.category')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {cats.map((c) => {
          const on = c.id === categoryId;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => setCategoryId(on ? null : c.id)}
              style={{
                height: 34, padding: '0 12px 0 8px', borderRadius: 999, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                fontWeight: 600, fontSize: 'var(--fs-13)', color: 'var(--text)', whiteSpace: 'nowrap', fontFamily: 'inherit',
                border: `1px solid ${on ? categoryColor(c) : 'var(--line)'}`,
                background: on ? `color-mix(in srgb, ${categoryColor(c)} 18%, var(--surface))` : 'var(--surface)',
              }}
            >
              <span style={{ display: 'flex', color: categoryColor(c) }}><CategoryIcon icon={c.icon} size={15} stroke={2} /></span>
              {c.name}
            </button>
          );
        })}
      </div>

      <span style={label}>{t('form.paymentMethod')}</span>
      <MethodPicker methods={review.methods} value={methodId} onChange={setMethodId} />

      <button
        type="button"
        role="switch"
        aria-checked={auto}
        data-testid="rule-auto"
        onClick={() => setAuto((v) => !v)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 'var(--tap)', marginTop: 12, padding: 0,
          border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text)', fontSize: 'var(--fs-15)', fontWeight: 600,
          fontFamily: 'inherit', textAlign: 'left',
        }}
      >
        <span style={{ flex: 1 }}>{t('inboxRules.auto')}</span>
        <span aria-hidden style={{ width: 42, height: 26, borderRadius: 999, background: auto ? 'var(--q10)' : 'var(--handle)', position: 'relative', flex: 'none', transition: 'background var(--dur-fast)' }}>
          <span style={{ position: 'absolute', top: 3, left: auto ? 19 : 3, width: 20, height: 20, borderRadius: 10, background: 'var(--knob)', transition: 'left var(--dur-fast)' }} />
        </span>
      </button>
      <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
        {t(auto ? 'inboxRules.autoOnHint' : 'inboxRules.autoOffHint')}
      </p>
      {fills > 0 && (
        <p data-testid="rule-preview" style={{ margin: '10px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
          {fill(t(fills === 1 ? 'inboxRules.fillsOne' : 'inboxRules.fills'), { n: fills })}
        </p>
      )}
      {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 'var(--fs-13)', color: 'var(--danger-text)' }}>{error}</p>}

      <SheetSave onClick={() => void save()} disabled={!valid || saving} />
      {existing && (
        <button
          type="button"
          onClick={() => void remove()}
          style={{ width: '100%', marginTop: 8, minHeight: 'var(--tap)', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--danger-text)', fontWeight: 600, fontSize: 'var(--fs-15)' }}
        >
          {t('inboxRules.delete')}
        </button>
      )}
    </Sheet>
  );
}
