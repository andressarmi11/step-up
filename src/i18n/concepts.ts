/**
 * Concepts the app itself writes into movements (the pay split, what was left
 * at a period's close). Screens match them in BOTH languages, since the row
 * may have been written while the app was in the other one, so they live here
 * and not only in the lazily loaded English table (texts.en.ts).
 */
export const SYSTEM_CONCEPTS = {
  pay: { es: 'Reparto de tu pago', en: 'Pay split' },
  closing: { es: 'Lo que sobró del cierre', en: 'Left over at close' },
  reconcile: { es: 'Ajuste de cuadre', en: 'Bank match adjustment' },
} as const;
