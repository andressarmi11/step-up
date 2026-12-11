/**
 * An aviso on Inicio, as the prototype draws it (1.42.0): one card row under
 * the big figure, only while it applies. A quiet square with the icon, what
 * is happening, the action in a quiet line and a chevron.
 * Llegó tu pago, Cierre de quincena, Por revisar and the tour's example use it.
 */
export function NowRow({ testId, tour, icon, text, sub, action, onClick, extra, tone }: {
  testId: string;
  tour?: string;
  icon: React.ReactNode;
  /** Kept for callers; the prototype draws every aviso's square in the same quiet grey. */
  tint?: string;
  text: React.ReactNode;
  /** A second line under the text. */
  sub?: React.ReactNode;
  action: string;
  onClick: () => void;
  extra?: React.ReactNode;
  /** 'danger' for what is already late. */
  tone?: 'danger';
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      data-tour={tour}
      onClick={onClick}
      className="row-hover"
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
        minHeight: 64, borderRadius: 'var(--radius-card)', background: 'var(--surface)', border: 'none',
        cursor: 'pointer', textAlign: 'left', color: 'var(--text)', font: 'inherit',
      }}
    >
      <span aria-hidden style={{
        width: 40, height: 40, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center',
        background: 'var(--surface-sunken)', color: tone === 'danger' ? 'var(--danger-text)' : 'var(--text-muted)',
      }}>
        {icon}
      </span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500, color: tone === 'danger' ? 'var(--danger-text)' : 'var(--text)' }}>{text}</span>
        <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{sub ?? action}</span>
      </span>
      {extra}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flex: 'none', color: 'var(--text-muted)' }}>
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}
