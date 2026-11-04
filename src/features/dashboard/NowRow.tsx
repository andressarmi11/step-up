/**
 * The "Ahora" slot on Inicio (Esencial lámina 1): one white row with a
 * coloured square, what is happening and a filled pill with the action.
 * Llegó tu pago, Cierre de quincena and Por revisar all use it.
 */
export function NowRow({ testId, tour, icon, tint, text, action, onClick, extra }: {
  testId: string;
  tour?: string;
  icon: React.ReactNode;
  /** A colour token, e.g. 'var(--positive)'. */
  tint: string;
  text: React.ReactNode;
  action: string;
  onClick: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      data-tour={tour}
      onClick={onClick}
      className="row-hover"
      style={{
        width: '100%', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px 10px 14px',
        minHeight: 56, borderRadius: 'var(--radius-card)', background: 'var(--surface)', border: 'none',
        cursor: 'pointer', textAlign: 'left', color: 'var(--text)', font: 'inherit',
      }}
    >
      <span aria-hidden style={{ width: 29, height: 29, borderRadius: 7, flex: 'none', display: 'grid', placeItems: 'center', background: tint, color: 'var(--knob)' }}>
        {icon}
      </span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600 }}>{text}</span>
      {extra}
      <span style={{ flex: 'none', height: 30, padding: '0 13px', borderRadius: 15, display: 'grid', placeItems: 'center', background: 'var(--q10)', color: 'var(--on-accent)', fontSize: 13, fontWeight: 600 }}>
        {action}
      </span>
    </button>
  );
}
