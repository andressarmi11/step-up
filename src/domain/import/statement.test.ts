import { describe, expect, it } from 'vitest';
import { inboxText, parseCsv, readAmount, readDate, readStatement } from './statement';
import { interpretText } from '../nlp/interpret';

describe('importar extracto', () => {
  it('lee montos colombianos y gringos', () => {
    expect(readAmount('$ 1.234.567,89')).toBeCloseTo(1234567.89);
    expect(readAmount('-45,000.00')).toBe(-45000);
    expect(readAmount('45.000')).toBe(45000);
    expect(readAmount('(12.500)')).toBe(-12500);
    expect(readAmount('Compra')).toBeNull();
  });

  it('lee fechas de banco y de Excel', () => {
    expect(readDate('03/10/2026')).toBe('2026-10-03');
    expect(readDate('2026/10/03')).toBe('2026-10-03');
    expect(readDate('20261003')).toBe('2026-10-03');
    expect(readDate(46298)).toBe('2026-10-03');
    expect(readDate(new Date(Date.UTC(2026, 9, 3)))).toBe('2026-10-03');
  });

  it('CSV con encabezado y columnas de débito y crédito', () => {
    const csv = 'Extracto cuenta de ahorros\nFecha;Descripción;Débito;Crédito;Saldo\n03/10/2026;COMPRA EXITO;45.000;;955.000\n30/09/2026;NOMINA EMPRESA SAS;;1.500.000;1.000.000\n;Total;45.000;1.500.000;\n';
    expect(readStatement(parseCsv(csv))).toEqual([
      { date: '2026-10-03', description: 'COMPRA EXITO', amount: 45000, type: 'expense' },
      { date: '2026-09-30', description: 'NOMINA EMPRESA SAS', amount: 1500000, type: 'income' },
    ]);
  });

  it('una sola columna con signo; y sin encabezado', () => {
    const signed = parseCsv('Date,Description,Amount\n2026-10-03,"UBER, TRIP",-23500\n2026-10-01,TRANSFER IN,100000');
    expect(readStatement(signed).map((r) => r.type)).toEqual(['expense', 'income']);
    const bare = parseCsv('03/10/2026,COMPRA EN RAPPI,"32.900"\n04/10/2026,PAGO PSE EPM,"120.000"');
    expect(readStatement(bare)).toHaveLength(2);
    expect(readStatement(bare).every((r) => r.type === 'expense')).toBe(true);
  });

  it('el texto pasa por el mismo lector del buzón', () => {
    const ctx = { conceptIndex: [], categoryIds: [], methodRows: [], defaultMethodId: null };
    const out = interpretText(inboxText({ date: '2026-10-03', description: 'EXITO COLOMBIA', amount: 45000, type: 'expense' }), '2026-11-04', ctx).parsed;
    expect(out).toMatchObject({ type: 'expense', amount: 45000, date: '2026-10-03', yaOcurrio: true });
    const inc = interpretText(inboxText({ date: '2026-09-30', description: 'NOMINA', amount: 1500000, type: 'income' }), '2026-11-04', ctx).parsed;
    expect(inc).toMatchObject({ type: 'income', amount: 1500000, date: '2026-09-30' });
  });
});
