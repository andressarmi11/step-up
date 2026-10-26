import { Segmented } from '@/components/ui/Segmented';
import type { PayDayShift } from '@/domain/holidays';
import { useT } from '@/i18n/language';

/**
 * "Si tu día de pago cae en fin de semana o festivo, ¿cuándo te pagan?"
 * (Root, 2026-10-26). What matters is when the company pays, not whether you
 * work weekends; Colombia's holidays are worked out on the device.
 */
export function PayShiftPicker({ value, onChange }: { value: PayDayShift; onChange: (v: PayDayShift) => void }) {
  const t = useT();
  return (
    <div>
      <p style={{ margin: '0 0 8px', fontSize: 'var(--text-sm)', fontWeight: 600 }}>{t('set.shiftQuestion')}</p>
      <Segmented
        tall
        label={t('set.shiftQuestion')}
        value={value}
        onChange={onChange}
        options={[
          { value: 'same', label: t('set.shiftSame') },
          { value: 'before', label: t('set.shiftBefore') },
          { value: 'after', label: t('set.shiftAfter') },
        ]}
      />
      <p style={{ margin: '8px 0 0', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', lineHeight: 1.45 }}>{t('set.shiftHelp')}</p>
    </div>
  );
}
