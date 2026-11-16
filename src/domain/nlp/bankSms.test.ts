import { describe, expect, it } from 'vitest';
import { cardPayment, cleanMerchant, moneyAfterDollar, parseBankSms } from './bankSms';
import { normalizeText } from './numbers';
import { parseUtterance } from './parse';

/** Audit 2026-10-26 (C1, C2, C5, C8): inbox messages, names and accounts changed. */
describe('bank SMS, audit 2026-10-26', () => {
  const at = (s: string, today: string) => parseUtterance(s, today);

  it('dates the movement by the SMS ("el 16/10"), not by the day it is read', () => {
    expect(at('Bancolombia: Compraste $19.400,00 en PTO PROD MIMO S EXIT con tu T.Deb *1111, el 16/10', '2026-10-19'))
      .toMatchObject({ amount: 19_400, date: '2026-10-16', yaOcurrio: true });
    expect(at('Bancolombia: Transferiste $46,000.00 por Boton Bancolombia a SUPERINTENDENCIA DE NOTARIADO desde producto *2222. 22/10', '2026-10-25'))
      .toMatchObject({ date: '2026-10-22' });
    // Arriving on 2 January, "el 31/12" is last year's.
    expect(at('Bancolombia: Compraste $6.909,00 en UBER*RIDES con tu T.Deb *1111, el 31/12', '2027-01-02').date).toBe('2026-12-31');
  });

  it('an SMS cut at "el 28" that arrives on the 2nd happened last month, already paid', () => {
    expect(at('Bancolombia: JUAN, transferiste $60,000.00 a la llave 3000000000 desde tu cuenta *2222 a PEDRO PEREZ el 28', '2026-11-02'))
      .toMatchObject({ date: '2026-10-28', yaOcurrio: true });
  });

  it('a purchase in dollars keeps its currency and cents', () => {
    expect(at('Bancolombia: Compraste USD29,00 en SENTRY con tu T.Cred *3333, el 17/10', '2026-10-17'))
      .toMatchObject({ type: 'expense', amount: 29, currency: 'USD', concept: 'Sentry' });
    expect(at('Bancolombia: Compraste USD12,99 en GITHUB, INC., el 15/10', '2026-10-15'))
      .toMatchObject({ amount: 12.99, currency: 'USD' });
    expect(moneyAfterDollar('12,99', true)).toBe(12.99);
    expect(moneyAfterDollar('12,99')).toBe(12);
  });

  it('paying the credit card off is named as such', () => {
    expect(cardPayment(normalizeText('Bancolombia: Pagaste $22,000 en la tarjeta de credito *3195 desde la cuenta *2222, el 14/10'))).toBe('Pago tarjeta *3195');
    expect(cardPayment(normalizeText('Bancolombia: Pagaste $20,000.00 a TU COMPRA SAS desde tu producto 2222'))).toBeNull();
  });

  it('the other usual ways to pay the card are a card payment, never income (audit 2026-11-15, FIN-6)', () => {
    const pay = (sms: string) => cardPayment(normalizeText(sms));
    expect(pay('Bancolombia: realizaste un abono a tu tarjeta de credito *1234 por $500.000 desde tu cuenta *5678')).toBe('Pago tarjeta *1234');
    expect(pay('Abono a tarjeta credito *1234 por $500.000')).toBe('Pago tarjeta *1234');
    expect(pay('Pagaste $500.000 a tu tarjeta de credito *1234')).toBe('Pago tarjeta *1234');
    expect(pay('Pagaste $500.000 en tu tarjeta de credito Bancolombia *1234')).toBe('Pago tarjeta *1234');
    expect(pay('Bancolombia: Pagaste $500.000 a tu T.Cred *6648 desde tu cuenta *5678')).toBe('Pago tarjeta *6648');
  });

  it("purchases with the card are not a card payment (Root's real SMS, 2026-11-15)", () => {
    const foot = ' Si tienes dudas, encuentranos aqui: 6045109095 o 018000931987. Estamos cerca.';
    const sms = [
      'Bancolombia: Compraste USD1,00 en LOUNGEKEY con tu T.Cred *6648, el 05/09/2026 a las 14:56.',
      'Bancolombia: Compraste COP31.473,00 en TEMU.COM* POÑ4001 con tu T.Cred *6648, el 04/09/2026 a las 12:20.',
      'Bancolombia: Compraste COP573.860,00 en MERCADO PAGO*CUEROSV con tu T.Cred *6648, el 01/09/2026 a las 16:50.',
      'Bancolombia: Pagaste $50.000 en EXITO con tu tarjeta de credito *1234',
    ];
    for (const s of sms) expect(cardPayment(normalizeText(s + foot))).toBeNull();
    expect(at(sms[2]! + foot, '2026-09-02')).toMatchObject({ amount: 573_860, type: 'expense' });
  });

  it('a transfer by key names the person; "TU COMPRA SAS" is a merchant', () => {
    expect(at('Bancolombia: JUAN, transferiste $60,000.00 a la llave 3000000000 desde tu cuenta *2222 a PEDRO PEREZ GOMEZ el 11/10', '2026-10-11').concept)
      .toBe('Pedro Perez Gomez');
    expect(at('Bancolombia: Pagaste $20,000.00 a TU COMPRA SAS desde tu producto 2222 el 14/10/2026 10:46:16. ¿Dudas? Llamanos al 6045109095. Estamos cerca', '2026-10-14').concept)
      .toBe('Tu Compra Sas');
  });
});

const TODAY = '2026-09-30';
const p = (s: string) => parseUtterance(s, TODAY);

/** Real Bancolombia messages (the user's own, amounts and names as they came). */
describe('bank SMS, as they really come', () => {
  it('2026-11-10: a QR payment and a transfer received, word for word', () => {
    expect(p('Bancolombia: ANDRES FELIPE PALACIOS SARMIENTO pagaste $30,000.00 por codigo QR desde tu cuenta *7145 a la llave 0092274079 el 05/11/2026 a las 20:11. Con codigo QR es facil y de una. Dudas al 018000912345'))
      .toMatchObject({ type: 'expense', amount: 30_000, concept: 'Pago QR', date: '2026-11-05' });
    expect(p('Bancolombia: Andrés, recibiste una transferencia de PABLO VELASQUEZ MARIN por $105,000.00 en tu cuenta *7145 conectada a la llave 1003969191 el 05/11/2026 a las 18:40'))
      .toMatchObject({ type: 'income', amount: 105_000, concept: 'Pablo Velasquez Marin', date: '2026-11-05' });
  });

  it('a transfer received: the amount after "$", not "una" (was $1)', () => {
    const r = p('Bancolombia: Andrés, recibiste una transferencia de SANDRA MILENA PALACIOS SARMIENTO por $300,000.00 en tu cuenta *7145 conectada a la llave 0052549599');
    expect(r).toMatchObject({ type: 'income', amount: 300_000, concept: 'Sandra Milena Palacios Sarmiento' });
  });

  it('a transfer received, the other template', () => {
    const r = p('Bancolombia: Recibiste una transferencia por $37,500 de BRYAN VELEZ en tu cuenta **7145, el 23/06/2026 a las 11:36. Si tienes dudas, hablemos: 018000931987. Siempre a tu lado.');
    expect(r).toMatchObject({ type: 'income', amount: 37_500, concept: 'Bryan Velez', date: '2026-06-23' });
  });

  it('a purchase with a processor prefix: the merchant, not "Compraste"', () => {
    const rappi = p('Bancolombia: Compraste $17.686,00 en RAPPI COLOMBIA*DL con tu T.Deb *9838, el 20/06/2026 a las 15:02. Si tienes dudas, encuentranos aqui: 6045109095 o 018000931987. Estamos cerca.');
    expect(rappi).toMatchObject({ type: 'expense', amount: 17_686, concept: 'Rappi Colombia', method: 'debit', date: '2026-06-20' });
    const didi = p('Bancolombia: Compraste $21.300,00 en DLO*Didi con tu T.Deb *9838, el 21/06/2026 a las 03:13. Si tienes dudas, encuentranos aqui: 6045109095 o 018000931987. Estamos cerca.');
    expect(didi).toMatchObject({ type: 'expense', amount: 21_300, concept: 'Didi' });
  });

  it('an amount written with "COP" instead of "$"', () => {
    const r = p('Bancolombia: Compraste COP45.990,00 en TIENDA PRUEBA con tu T.Cred *1234, el 18/10');
    expect(r).toMatchObject({ type: 'expense', amount: 45_990, concept: 'Tienda Prueba' });
  });

  it('a QR payment and a deposit at a corresponsal', () => {
    const qr = p('Bancolombia: ANDRES FELIPE PALACIOS SARMIENTO pagaste $71,200.00 por codigo QR desde tu cuenta *7145 a la llave 0052549599 el 18/06/2026 a las 18:30. Con codigo QR es facil y de una. Dudas al 018000912345');
    expect(qr).toMatchObject({ type: 'expense', amount: 71_200, concept: 'Pago QR' });
    const dep = p('Bancolombia: Recibiste una consignacion por $72,000 desde el corresponsal BARRIO VILLA HEERMOSA MEDELLIN en MEDELLIN, el 18/06/26 19:47.');
    expect(dep).toMatchObject({ type: 'income', amount: 72_000, concept: 'Consignación' });
  });

  it('payroll with US-style figure (2026-11-10, read whole; iOS cut it before "de NEOSTELLA")', () => {
    const r = p('Bancolombia: Recibiste un pago de Nomina de NEOSTELLA COLOM por $4,370,000.00 en tu cuenta de Ahorros el 10/11/2026 a las 10:36');
    expect(r).toMatchObject({ type: 'income', amount: 4_370_000, concept: 'Nomina de Neostella Colom' });
  });

  it('money sent to someone', () => {
    const r = p('Bancolombia: Enviaste $50.000 a JUAN PEREZ desde tu cuenta *7145 el 10/09/2026.');
    expect(r).toMatchObject({ type: 'expense', amount: 50_000, concept: 'Juan Perez' });
  });

  it('shorter or reordered messages still work', () => {
    expect(p('Compraste $4.860 en Didi')).toMatchObject({ type: 'expense', amount: 4_860, concept: 'Didi' });
    expect(p('Recibiste $1.200.000 de Nomina Empresa SAS')).toMatchObject({ type: 'income', amount: 1_200_000 });
    expect(p('Bancolombia: recibiste una transferencia sin monto de SANDRA')).toMatchObject({ amount: null });
  });
});

describe('moneyAfterDollar', () => {
  it('reads Colombian and US-style figures, dropping cents', () => {
    expect(moneyAfterDollar('300,000.00')).toBe(300_000);
    expect(moneyAfterDollar('17.686,00')).toBe(17_686);
    expect(moneyAfterDollar('4.860')).toBe(4_860);
    expect(moneyAfterDollar('72,000')).toBe(72_000);
    expect(moneyAfterDollar('1.200.000')).toBe(1_200_000);
    expect(moneyAfterDollar('45')).toBe(45);
  });

  it('a full stop or comma closing the sentence is not a separator (audit 2026-11-15, FIN-2)', () => {
    expect(moneyAfterDollar('300,000.00.')).toBe(300_000);
    expect(moneyAfterDollar('45.000,00,')).toBe(45_000);
    expect(moneyAfterDollar('17.686,00.')).toBe(17_686);
    expect(moneyAfterDollar('4.860.')).toBe(4_860);
    expect(p('Bancolombia: Recibiste una transferencia por $300,000.00. de JUAN')).toMatchObject({ amount: 300_000 });
  });
});

describe('cleanMerchant', () => {
  it('drops processor prefixes and web suffixes, title-cases', () => {
    expect(cleanMerchant('rappi colombia*dl')).toBe('Rappi Colombia');
    expect(cleanMerchant('dlo*didi')).toBe('Didi');
    expect(cleanMerchant('uber *trip help.uber.com')).toBe('Uber');
    expect(cleanMerchant('netflix.com')).toBe('Netflix');
  });
});

describe('balance before the amount (audit 2026-11-15, FIN-12)', () => {
  it('skips the "$" right after "saldo"', () => {
    const sms = normalizeText('Tu saldo disponible es $1.500.000. Compraste $20.000 en EXITO');
    expect(parseBankSms(sms)?.amount).toBe(20_000);
  });
  it('skips "cupo" too and keeps a balance at the end', () => {
    expect(parseBankSms(normalizeText('Cupo disponible $3.000.000. Compraste $45.000 en UBER'))?.amount).toBe(45_000);
    expect(parseBankSms(normalizeText('Compraste $45.000 en UBER. Saldo $900.000'))?.amount).toBe(45_000);
  });
});
