import { useT } from '@/i18n/language';
import { clampClarity, sheetTint, useGlassSheets } from '@/lib/glassSheets';
import { Switch } from './ui';

/**
 * "Liquid Glass" under the bar (plan-asistente-y-glass 3b): the sheets that
 * rise from the bottom go glass, with Claridad. A preview on colour shows
 * the tint the real sheets get; the setting applies at once.
 */
export function GlassSheetsSection() {
  const t = useT();
  const [glass, setGlass] = useGlassSheets();
  const tint = `color-mix(in srgb, var(--surface) ${sheetTint(glass.clarity)}%, transparent)`;
  return (
    <section aria-labelledby="glass-title">
      <h2 id="glass-title" style={{ margin: '26px 16px 7px', fontSize: 'var(--fs-12)', fontWeight: 500, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
        {t('glassSheets.title')}
      </h2>
      <div style={{ background: 'var(--surface)', borderRadius: 14, padding: 14 }}>
        <div
          role="img"
          aria-label={t('glassSheets.preview')}
          data-testid="glass-preview"
          style={{
            position: 'relative', height: 120, borderRadius: 14, overflow: 'hidden',
            background: 'linear-gradient(135deg, var(--q10), #8B5CF6 45%, var(--q25) 80%, var(--positive))',
          }}
        >
          <div
            aria-hidden
            style={{
              position: 'absolute', left: 14, right: 14, bottom: -1, height: 70, borderRadius: '20px 20px 0 0',
              display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 'var(--fs-15)', color: 'var(--text)',
              ...(glass.on
                ? {
                    background: tint, backdropFilter: 'blur(24px) saturate(190%)', WebkitBackdropFilter: 'blur(24px) saturate(190%)',
                    border: '1px solid var(--nav-glass-border)', boxShadow: 'inset 0 1px 1px var(--nav-glass-highlight)',
                  }
                : { background: 'var(--surface)' }),
            }}
          >
            {t('glassSheets.previewSheet')}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-15)' }}>{t('glassSheets.on')}</span>
            <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('glassSheets.onSub')}</span>
          </span>
          <Switch on={glass.on} onChange={(on) => setGlass({ ...glass, on })} label={t('glassSheets.on')} />
        </div>

        {glass.on && (
          <label style={{ display: 'block', marginTop: 16 }}>
            <span style={{ fontSize: 'var(--fs-15)' }}>{t('glassSheets.clarity')}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={glass.clarity}
              onChange={(e) => setGlass({ ...glass, clarity: clampClarity(Number(e.target.value)) })}
              aria-label={t('glassSheets.clarityAria')}
              aria-valuetext={`${glass.clarity}%`}
              style={{ width: '100%', marginTop: 8, accentColor: 'var(--link)' }}
            />
            <span style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
              <span>{t('glassSheets.solider')}</span>
              <span>{t('glassSheets.clearer')}</span>
            </span>
          </label>
        )}

        <p style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)', margin: '12px 0 0', lineHeight: 1.45 }}>
          {t('glassSheets.note')}
        </p>
      </div>
    </section>
  );
}
