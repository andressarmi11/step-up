import { IconChevronDown, IconPencil } from '@tabler/icons-react';
import { useT } from '@/i18n/language';
import { CategoryAvatar } from '@/components/ui/CategoryIcon';
import { formatMoney } from '@/domain/money/format';
import { fill } from '@/lib/dateLabels';

/**
 * A foldable card (§9c): the header is a button with the title, a summary
 * on the right ("$ 6.559.000", "89% usado") and a chevron that rotates.
 */
export function ChartCard({ title, summary, collapsed, onToggle, onEdit, children }: {
  title: string; summary: string; collapsed: boolean; onToggle: () => void;
  /** The drawn charts have a pencil in the corner (Índigo §5); the fixed-format ones don't. */
  onEdit?: () => void;
  children: React.ReactNode;
}) {
  const t = useT();
  return (
    <section style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-card)', marginBottom: 12, overflow: 'hidden' }}>
      <h2 style={{ margin: 0, display: 'flex', alignItems: 'center' }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <FoldButton title={title} collapsed={collapsed} onToggle={onToggle} label={fill(t('analytics.toggleCard'), { title })} padding={onEdit ? '16px 6px 16px 16px' : 16}>
            {summary && (
              <span className="figures" style={{ flex: 'none', fontSize: 13, fontWeight: 400, color: 'var(--text-muted)' }}>{summary}</span>
            )}
          </FoldButton>
        </span>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            aria-label={fill(t('chart.edit'), { title })}
            style={{
              width: 34, height: 34, marginRight: 10, flex: 'none', display: 'grid', placeItems: 'center', borderRadius: 10,
              border: 'none', background: 'var(--surface-sunken)', color: 'var(--text-muted)', cursor: 'pointer',
            }}
          >
            <IconPencil size={16} stroke={1.9} aria-hidden />
          </button>
        )}
      </h2>
      {!collapsed && <div style={{ padding: '0 16px 16px' }}>{children}</div>}
    </section>
  );
}

/** The header button of a foldable card: title, whatever goes beside it, the chevron. */
export function FoldButton({ title, collapsed, onToggle, label, children, padding = 16, grow = true }: {
  title: string; collapsed: boolean; onToggle: () => void; label: string; children?: React.ReactNode; padding?: number | string;
  /** The title takes the free space (the summary goes to the right edge); off, what's beside it follows the title. */
  grow?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      aria-label={label}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding,
        border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text)', textAlign: 'left',
      }}
    >
      <span style={{ flex: grow ? 1 : 'none', minWidth: 0, fontSize: grow ? 16 : 17, fontWeight: 700 }}>{title}</span>
      {children}
      <IconChevronDown
        size={18}
        stroke={2}
        aria-hidden
        style={{ flex: 'none', color: 'var(--text-faint)', transform: collapsed ? 'none' : 'rotate(180deg)', transition: 'transform var(--dur-fast) var(--ease-spring-out)' }}
      />
    </button>
  );
}

export interface CategoryRowData { id: string; name: string; icon: string; color: string; amount: number }

/** One category in "Gastos por categoría". Tapping it opens its detail — what the donut used to do. */
export function CategoryRow({ row: r, first, total, onOpen }: {
  row: CategoryRowData; first: boolean; total: number; onOpen: (id: string | null) => void;
}) {
  const pct = total > 0 ? Math.round((r.amount / total) * 100) : 0;
  const disabled = r.id === '__other__';
  return (
    <button
      type="button"
      onClick={() => !disabled && onOpen(r.id === 'none' ? null : r.id)}
      disabled={disabled}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0',
        border: 'none', borderTop: first ? 'none' : '1px solid var(--line)',
        background: 'none', cursor: disabled ? 'default' : 'pointer',
        textAlign: 'left', color: 'var(--text)',
      }}
    >
      <CategoryAvatar icon={r.icon} color={r.color} size={34} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 15 }}>
          <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
          <span className="figures" style={{ fontWeight: 700, flex: 'none' }}>{formatMoney(r.amount)}</span>
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
          <span style={{ flex: 1, height: 5, borderRadius: 3, background: 'var(--line)', overflow: 'hidden' }}>
            <span style={{ display: 'block', width: `${pct}%`, height: '100%', borderRadius: 3, background: r.color }} />
          </span>
          <span className="figures" style={{ flex: 'none', width: 30, textAlign: 'right', fontSize: 12, color: 'var(--text-muted)' }}>{pct}%</span>
        </span>
      </span>
    </button>
  );
}

/** One merchant in "Dónde más gastas": its initial, purchases and share. Not a button: nothing opens. */
export function MerchantRow({ name, count, amount, total, first, onOpen }: {
  name: string; count: number; amount: number; total: number; first: boolean; onOpen?: () => void;
}) {
  const t = useT();
  const pct = total > 0 ? Math.round((amount / total) * 100) : 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="merchant-row"
      style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0',
        width: '100%', border: 'none', borderTop: first ? 'none' : '1px solid var(--line)', borderRadius: 0, background: 'none', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: onOpen ? 'pointer' : 'default',
      }}
    >
      <span aria-hidden style={{
        width: 34, height: 34, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center',
        background: 'var(--surface-sunken)', color: 'var(--q10-text)', fontWeight: 700, fontSize: 14,
      }}>{name.charAt(0).toUpperCase()}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 15 }}>
          <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
          <span className="figures" style={{ fontWeight: 700, flex: 'none' }}>{formatMoney(amount)}</span>
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
          <span style={{ flex: 1, height: 5, borderRadius: 3, background: 'var(--line)', overflow: 'hidden' }}>
            <span style={{ display: 'block', width: `${pct}%`, height: '100%', borderRadius: 3, background: 'var(--q10)' }} />
          </span>
          <span style={{ flex: 'none', fontSize: 12, color: 'var(--text-muted)' }}>
            {fill(t(count === 1 ? 'analytics.purchase' : 'analytics.purchases'), { n: count })}
          </span>
        </span>
      </span>
    </button>
  );
}

/** The categories' stacked bar, 3px apart (10px). */
export function CategoryBar({ rows, total }: { rows: CategoryRowData[]; total: number }) {
  return (
    <div aria-hidden style={{ display: 'flex', gap: 3, height: 10, margin: '0 0 6px' }}>
      {rows.map((r) => (
        <span key={r.id} style={{ width: `${(r.amount / total) * 100}%`, minWidth: 4, borderRadius: 5, background: r.color }} />
      ))}
    </div>
  );
}
