import { MovementAvatar } from '@/components/ui/BrandIcon';
import { Chevron } from '@/components/ui/Chevron';
import { useAllTransactions } from '@/data/local/allTransactions';
import { useState, useMemo } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { ChipRow } from '@/components/ui/ChipRow';
import { Segmented } from '@/components/ui/Segmented';
import { formatMoney } from '@/domain/money/format';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import type { Category, Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { EMPTY } from '@/lib/empty';
import { shortDay } from '@/lib/formatShortDate';
import { useInboxContext, useInboxReviewContext } from './InboxProvider';
import { useSourceLine } from './InboxFields';
import type { Draft } from './review';

/**
 * Por revisar (Índigo §2.1): a full screen with what arrived on its own.
 * Pendientes: category chip, Descartar and Anotar on each row; one that
 * lacks the amount or the concept opens the one-by-one sheet to complete
 * it. Anotados: what was recorded from here, newest first.
 */
export function ReviewScreen() {
  const t = useT();
  const navigate = useNavigate();
  const { enabled } = useInboxContext();
  const review = useInboxReviewContext();
  const sourceLine = useSourceLine();
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const [catOpen, setCatOpen] = useState<string | null>(null);
  const all = useAllTransactions();
  const recorded = useMemo(() => all?.filter((tx) => tx.source !== undefined) ?? EMPTY, [all]);

  if (!enabled || !review) return <Navigate to="/" replace />;
  const items = review.items;
  const categories = review.categories.filter((c) => !c.isArchived);
  const done = [...recorded].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30);

  function record(d: Draft) {
    if (!d.complete || d.currency !== review!.mainCurrency) {
      review!.openAt(d.entry.id);
      return;
    }
    // Anotar with no category files it under Compras (Índigo §2.1), or Otros
    // if the user deleted Compras: never a category they no longer have.
    const fallback = ['cat-compras', 'cat-otros'].find((id) => categories.some((c) => c.id === id)) ?? null;
    const target = d.categoryId || d.type === 'income' || !fallback ? d : { ...d, categoryId: fallback };
    if (target !== d) review!.patch({ categoryId: fallback }, d);
    review!.accept(target);
  }

  const card: React.CSSProperties = {
    marginTop: 14, background: 'var(--surface)', borderRadius: 20, overflow: 'hidden',
  };

  return (
    <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 var(--gap-l)' }}>
      <div style={{ display: 'flex', alignItems: 'center', height: 44 }}>
        <button
          type="button"
          onClick={() => navigate('/')}
          style={{ border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', fontWeight: 500, cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: 4 }}
        >
          <Chevron dir="left" size={20} />{t('nav.home')}
        </button>
      </div>
      <h1 style={{ margin: '4px 0 2px', fontSize: 'var(--fs-34)', fontWeight: 600, letterSpacing: '-0.025em' }}>{t('inbox.navTitle')}</h1>
      <p style={{ margin: 0, fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('review.subtitle')}</p>

      <div style={{ marginTop: 16 }}>
        <Segmented
          label={t('review.views')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pending', label: fill(t('review.tabPending'), { n: items.length }) },
            { value: 'done', label: t('review.tabDone') },
          ]}
        />
      </div>

      {tab === 'pending' ? (
        <>
          <section aria-label={t('inbox.navTitle')} style={card}>
            {items.map((d, i) => {
              const cat = categories.find((c) => c.id === d.categoryId);
              const income = d.type === 'income';
              const ready = d.complete && d.currency === review.mainCurrency;
              const open = catOpen === d.entry.id;
              const options = categories.filter((c) => c.kind === 'both' || c.kind === d.type);
              return (
                <div key={d.entry.id} data-testid="review-row" style={{ padding: '12px 14px', borderTop: i > 0 ? '1px solid var(--line)' : 'none' }}>
                  <button
                    type="button"
                    onClick={() => review.openAt(d.entry.id)}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: 0, border: 'none', background: 'none', color: 'var(--text)', textAlign: 'left', cursor: 'pointer' }}
                  >
                    <MovementAvatar concept={d.concept} icon={cat?.icon ?? (income ? 'salary' : 'other')} color={cat ? categoryColor(cat) : UNCATEGORIZED_COLOR} size={38} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 'var(--fs-17)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {d.concept || '—'}
                      </span>
                      <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: d.missing ? 'var(--danger-text)' : 'var(--text-muted)' }}>
                        {d.missing === 'amount' ? t('inbox.missingAmountRow') : d.missing === 'concept' ? t('inbox.missingConceptRow') : sourceLine(d, false)}
                      </span>
                    </span>
                    <b className="figures" style={{ fontSize: 'var(--fs-17)', fontWeight: 600, color: d.amount == null ? 'var(--danger-text)' : income ? 'var(--positive-text)' : 'var(--text)' }}>
                      {d.amount == null ? t('inbox.noAmount') : `${income ? '+' : ''}${formatMoney(d.amount, d.currency)}`}
                    </b>
                  </button>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setCatOpen(open ? null : d.entry.id)}
                      style={{
                        flex: 1, minWidth: 0, height: 36, borderRadius: 999, border: '1px solid var(--line-strong)', background: 'none',
                        color: cat ? 'var(--text)' : 'var(--text-muted)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer',
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      }}
                    >
                      {cat?.name ?? t('categories.none')} ▾
                    </button>
                    <button
                      type="button"
                      onClick={() => review.discard(d)}
                      disabled={review.busy}
                      style={{ height: 36, padding: '0 14px', borderRadius: 999, border: 'none', background: 'var(--surface-sunken)', color: 'var(--text-muted)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer' }}
                    >
                      {t('inbox.discard')}
                    </button>
                    <button
                      type="button"
                      onClick={() => record(d)}
                      disabled={review.busy}
                      style={{
                        height: 36, padding: '0 16px', borderRadius: 999, border: 'none', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer',
                        background: 'var(--action)', color: 'var(--on-action)',
                      }}
                    >
                      {ready ? t(d.status === 'pending' ? 'inbox.schedule' : 'inbox.record') : t('review.complete')}
                    </button>
                  </div>
                  {open && (
                    <div style={{ margin: '10px -14px 0' }}>
                      <ChipRow<Category>
                        items={options}
                        keyOf={(c) => c.id}
                        selected={d.categoryId}
                        onSelect={(c) => { review.patch({ categoryId: c.id }, d); setCatOpen(null); }}
                        ariaLabel={t('form.category')}
                        renderChip={(c) => (
                          <><span style={{ display: 'flex', color: categoryColor(c) }}><CategoryIcon icon={c.icon} size={14} /></span>{c.name}</>
                        )}
                      />
                    </div>
                  )}
                </div>
              );
            })}
            {items.length === 0 && (
              <p style={{ margin: 0, padding: 22, textAlign: 'center', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('review.allClear')}</p>
            )}
          </section>
          <p style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)', margin: '10px 4px 0', lineHeight: 1.45 }}>{t('review.footNote')}</p>
        </>
      ) : (
        <section aria-label={t('review.tabDone')} style={card}>
          {done.map((tx, i) => <DoneRow key={tx.id} tx={tx} first={i === 0} categories={categories} />)}
          {done.length === 0 && (
            <p style={{ margin: 0, padding: 22, textAlign: 'center', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('review.nothingDone')}</p>
          )}
        </section>
      )}
    </div>
  );
}

function DoneRow({ tx, first, categories }: { tx: Transaction; first: boolean; categories: Category[] }) {
  const t = useT();
  const cat = categories.find((c) => c.id === tx.categoryId);
  const income = tx.type === 'income';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderTop: first ? 'none' : '1px solid var(--line)' }}>
      <MovementAvatar concept={tx.concept} icon={cat?.icon ?? (income ? 'salary' : 'other')} color={cat ? categoryColor(cat) : UNCATEGORIZED_COLOR} size={38} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 'var(--fs-17)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tx.concept}</span>
        <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
          {[t(`inbox.src.${tx.source!}`), tx.sourceLabel, shortDay(tx.date)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <b className="figures" style={{ fontSize: 'var(--fs-17)', fontWeight: 600, color: income ? 'var(--positive-text)' : 'var(--text)' }}>
        {income ? '+' : ''}{formatMoney(tx.amount)}
      </b>
    </div>
  );
}
