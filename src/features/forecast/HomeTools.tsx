import { IconCalculator, IconChevronRight, IconRoute } from '@tabler/icons-react';
import { useNavigate } from 'react-router-dom';
import { formatMoney } from '@/domain/money/format';
import type { ForecastVerdict } from '@/domain/period/forecast';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { VERDICT_TONE } from './tone';

/**
 * Inicio (1.48.0): "¿Me alcanza?" and "Cómo llegas al 25" as one grouped
 * card of two rows under the avisos, the same quiet rows as the rest of
 * Inicio in the three looks. The second says its verdict in words, the
 * colour of its square only repeats it.
 */
export function HomeTools({ verdict, end, lowest, payDay }: { verdict: ForecastVerdict; end: number; lowest: number; payDay: number }) {
  const t = useT();
  const navigate = useNavigate();
  const tone = VERDICT_TONE[verdict];
  return (
    <section data-testid="home-tools" aria-label={t('afford.groupLabel')} style={{ background: 'var(--surface)', borderRadius: 'var(--radius-card)', overflow: 'hidden' }}>
      <Row
        testId="home-afford"
        icon={<IconCalculator size={20} stroke={1.8} />}
        title={t('afford.title')}
        sub={t('afford.rowSub')}
        onClick={() => navigate('/me-alcanza')}
      />
      <div aria-hidden style={{ height: 0.5, background: 'var(--line)', marginLeft: 68 }} />
      <Row
        testId="home-reach"
        icon={<IconRoute size={20} stroke={1.8} />}
        iconStyle={{ background: tone.soft, color: tone.text }}
        title={fill(t(`reach.${verdict}`), { day: payDay })}
        sub={verdict === 'already' || verdict === 'short'
          ? fill(t('reach.rowShort'), { amount: formatMoney(-lowest) })
          : fill(t('reach.endNote'), { amount: formatMoney(end) })}
        onClick={() => navigate('/como-llegas')}
      />
    </section>
  );
}

export function Row({ testId, icon, iconStyle, title, sub, onClick }: {
  testId: string; icon: React.ReactNode; iconStyle?: React.CSSProperties; title: string; sub: string; onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className="row-hover"
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 64,
        background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--text)', font: 'inherit',
      }}
    >
      <span aria-hidden style={{
        width: 40, height: 40, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center',
        background: 'var(--surface-sunken)', color: 'var(--text-muted)', ...iconStyle,
      }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500 }}>{title}</span>
        <span className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{sub}</span>
      </span>
      <IconChevronRight size={16} stroke={2} aria-hidden style={{ flex: 'none', color: 'var(--text-muted)' }} />
    </button>
  );
}
