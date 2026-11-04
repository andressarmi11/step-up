/**
 * When glass must turn solid (plan-asistente-y-glass, accesibilidad): the
 * phone asks for less transparency, the browser can't blur (old Firefox),
 * or the phone is low-end (navigator.deviceMemory ≤ 2 GB), where a
 * backdrop-filter costs frames.
 */
export function reducedTransparency(): boolean {
  try {
    if (window.matchMedia('(prefers-reduced-transparency: reduce)').matches) return true;
  } catch { /* no matchMedia: carry on */ }
  try {
    const css = window.CSS;
    if (css?.supports && !css.supports('backdrop-filter', 'blur(1px)') && !css.supports('-webkit-backdrop-filter', 'blur(1px)')) return true;
  } catch { /* no CSS.supports: assume it blurs */ }
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return typeof memory === 'number' && memory <= 2;
}
