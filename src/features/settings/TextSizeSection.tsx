import { Segmented } from '@/components/ui/Segmented';
import { useT } from '@/i18n/language';
import { useTextSize, type TextSize } from '@/lib/textSize';

/** "Texto: Normal / Grande" (audit 2026-11-15 FE-4): applies at once, on this phone. */
export function TextSizeSection() {
  const t = useT();
  const [size, setSize] = useTextSize();
  const options: Array<{ value: TextSize; label: string }> = [
    { value: 'normal', label: t('textSize.normal') },
    { value: 'large', label: t('textSize.large') },
  ];
  return (
    <section aria-labelledby="text-size-title">
      <h2 id="text-size-title" style={{ margin: '26px 16px 7px', fontSize: 'var(--fs-12)', fontWeight: 500, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
        {t('textSize.title')}
      </h2>
      <div style={{ background: 'var(--surface)', borderRadius: 14, padding: 14 }}>
        <Segmented options={options} value={size} onChange={setSize} label={t('textSize.title')} tall />
        <p style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)', margin: '12px 0 0', lineHeight: 1.45 }}>
          {t('textSize.note')}
        </p>
      </div>
    </section>
  );
}
