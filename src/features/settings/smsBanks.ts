/**
 * What the SMS automation listens for, per bank: a word every movement SMS
 * of that bank carries, so the automation fires on that bank's messages and
 * not on any text with a "$" in it (ads carry those too). iOS takes only
 * one "Message Contains" per automation; changing banks means editing that
 * word, nothing else.
 */
export const SMS_BANKS: Array<{ id: string; name: string; word: string }> = [
  { id: 'bancolombia', name: 'Bancolombia', word: 'Bancolombia' },
  { id: 'davivienda', name: 'Davivienda', word: 'Davivienda' },
  { id: 'bogota', name: 'Banco de Bogotá', word: 'Banco de Bogota' },
  { id: 'bbva', name: 'BBVA', word: 'BBVA' },
  { id: 'nequi', name: 'Nequi', word: 'Nequi' },
  { id: 'daviplata', name: 'DaviPlata', word: 'DaviPlata' },
  { id: 'colpatria', name: 'Scotiabank Colpatria', word: 'Colpatria' },
  { id: 'occidente', name: 'Banco de Occidente', word: 'Occidente' },
  { id: 'avvillas', name: 'AV Villas', word: 'AV Villas' },
  { id: 'popular', name: 'Banco Popular', word: 'Banco Popular' },
  { id: 'falabella', name: 'Banco Falabella', word: 'Falabella' },
  { id: 'itau', name: 'Itaú', word: 'Itau' },
  { id: 'cajasocial', name: 'Banco Caja Social', word: 'Caja Social' },
];
