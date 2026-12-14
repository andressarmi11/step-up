import { IconAlertTriangle, IconCheck, IconQuestionMark, IconX } from '@tabler/icons-react';
import { formatMoney } from '@/domain/money/format';
import type { ForecastVerdict, Verdict as AffordVerdict } from '@/domain/period/forecast';
import { useT } from '@/i18n/language';
import { VERDICT_TONE } from './tone';

/** Read out, not shown. */
export const SR: React.CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };

export const box: React.CSSProperties = {
  background: 'var(--surface)', borderRadius: 'var(--radius-card)', padding: 16, display: 'flex', flexDirection: 'column',
};

export const fieldLabel: React.CSSProperties = { display: 'block', marginBottom: 8, fontSize: 'var(--fs-13)', color: 'var(--text-muted)' };

/** One option of a choice: 44 px tall, the chosen one filled with the app's one accent. */
export const chip = (on: boolean): React.CSSProperties => ({
  minHeight: 44, padding: '0 16px', borderRadius: 999, border: 'none', cursor: 'pointer', font: 'inherit', fontSize: 'var(--fs-15)',
  background: on ? 'var(--action)' : 'var(--surface-sunken)', color: on ? 'var(--on-action)' : 'var(--text)', fontWeight: on ? 500 : 400,
});

const ICON = { ok: IconCheck, calm: IconCheck, tight: IconAlertTriangle, short: IconX, already: IconX, no: IconX, unknown: IconQuestionMark };

/** The verdict: icon, words and one sentence; read out when it changes. */
export function Verdict({ testId, verdict, title, note }: { testId: string; verdict: AffordVerdict | ForecastVerdict; title: string; note: string }) {
  const tone = VERDICT_TONE[verdict];
  const Icon = ICON[verdict];
  return (
    <div data-testid={testId} data-verdict={verdict} role="status" aria-live="polite" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: 16, borderRadius: 'var(--radius-card)', background: tone.soft }}>
      <span aria-hidden style={{ width: 36, height: 36, flex: 'none', borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--surface)', color: tone.text }}>
        <Icon size={20} stroke={2} />
      </span>
      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <b style={{ fontSize: 'var(--fs-17)', fontWeight: 600, color: 'var(--text)' }}>{title}</b>
        {note && <span className="figures" style={{ fontSize: 'var(--fs-15)', color: 'var(--text-2)' }}>{note}</span>}
      </span>
    </div>
  );
}

/** A row of the effect card: the label, and the figure (before → after when it changes). Wraps with Texto grande. */
export function Kv({ label, before, after, text }: { label: string; before?: number; after?: number; text?: string }) {
  const t = useT();
  const money = (v: number) => <span style={{ color: v < 0 ? 'var(--danger-text)' : 'inherit' }}>{formatMoney(v)}</span>;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, rowGap: 2, minHeight: 44, padding: '10px 0', borderTop: '0.5px solid var(--line)' }}>
      <span style={{ fontSize: 'var(--fs-15)', color: 'var(--text-2)' }}>{label}</span>
      <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 500, marginLeft: 'auto', textAlign: 'right' }}>
        {text ?? (<>
          {before !== undefined && before !== after && (<>
            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}><span style={SR}>{t('afford.before')} </span>{formatMoney(before)}</span>
            <span aria-hidden style={{ color: 'var(--text-muted)', fontWeight: 400 }}> → </span>
            <span style={SR}>{t('afford.after')} </span>
          </>)}
          {after !== undefined && money(after)}
        </>)}
      </span>
    </div>
  );
}

/** The fine print under each screen. */
export function Notes({ lines }: { lines: string[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '0 4px' }}>
      {lines.map((l) => <p key={l} style={{ margin: 0, fontSize: 'var(--fs-13)', lineHeight: 1.45, color: 'var(--text-muted)' }}>{l}</p>)}
    </div>
  );
}
