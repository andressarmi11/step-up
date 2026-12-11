import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useT } from '@/i18n/language';

/**
 * The month as a card with its arrows (prototype, 1.42.0): "‹ Diciembre 2026 ›",
 * "Este mes" under it on today's month, "Volver a hoy" on any other.
 */
export function MonthCard({ label, isCurrent, onPrev, onNext, onToday }: {
  label: string;
  isCurrent: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToday?: () => void;
}) {
  const t = useT();
  const arrow: React.CSSProperties = {
    width: 44, height: 44, flex: 'none', display: 'grid', placeItems: 'center', border: 'none', borderRadius: 10,
    background: 'none', color: 'var(--text-muted)', cursor: 'pointer',
  };
  return (
    <div data-testid="month-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 4, borderRadius: 14, background: 'var(--surface)' }}>
      <button type="button" aria-label={t('nav.prevMonth')} onClick={onPrev} style={arrow}><IconChevronLeft size={20} stroke={2} aria-hidden /></button>
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}>
        <span aria-live="polite" style={{ fontSize: 'var(--fs-17)', fontWeight: 600 }}>{label}</span>
        {isCurrent
          ? <span style={{ minHeight: 24, display: 'inline-flex', alignItems: 'center', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('home.thisMonth')}</span>
          : <button type="button" className="hit" onClick={onToday} style={{ minHeight: 24, display: 'inline-flex', alignItems: 'center', padding: 0, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-13)', cursor: 'pointer' }}>{t('nav.backToToday')}</button>}
      </span>
      <button type="button" aria-label={t('nav.nextMonth')} onClick={onNext} style={arrow}><IconChevronRight size={20} stroke={2} aria-hidden /></button>
    </div>
  );
}
