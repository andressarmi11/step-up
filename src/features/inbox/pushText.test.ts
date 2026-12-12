import { describe, expect, it } from 'vitest';
import { cutReading, dailyPush, ignoredMerchant, pushText, READINGS_WINDOW_MS, sameSmsReading, smsIsMovement } from './pushText';

const base = { today: '2026-09-30', currency: 'COP', pending: 1 } as const;

describe('pushText (BANDEJA.md, 3a)', () => {
  it('says what it understood: amount and merchant', () => {
    const { title, body } = pushText('Bancolombia: Compraste $500.000,00 en RESTAURANTE EL CIELO con tu T.Deb *4521', { ...base, language: 'es' });
    expect(title).toBe('Step up');
    expect(body).toMatch(/^Gasto de \$\s500\.000 en /);
    expect(body).toContain('Toca para revisarlo antes de anotarlo.');
  });

  it('a sentence-ending full stop does not multiply the amount by 100 (FIN-2)', () => {
    const { body } = pushText('Bancolombia: Recibiste una transferencia por $300,000.00.', { ...base, language: 'es' });
    expect(body).toMatch(/\$\s300\.000(?!\.000)/);
  });

  it('without an amount, says so', () => {
    const { body } = pushText('Bancolombia: Compra aprobada en UBER con tu tarjeta.', { ...base, language: 'es' });
    expect(body).toMatch(/No pude leer el monto\./);
    expect(body).not.toMatch(/\$/);
  });

  it('in English, and grouped when several are waiting', () => {
    const { body } = pushText('Nequi: Recibiste $120.000 de JUAN PEREZ.', { ...base, language: 'en', pending: 4 });
    expect(body).toMatch(/^Income of \$\s120\.000 from /);
    expect(body).toContain('4 to review. Tap to see them.');
  });

  it('the committed bundle for the Edge Function says the same (npm run build:push-text)', async () => {
    // Behaviour, not bytes: a text elsewhere in the dictionary changing must
    // not force a rebuild; the parser or a push text changing must.
    // @ts-expect-error generated plain JS, no types
    const bundled = (await import('../../../supabase/functions/ingest/pushText.gen.js')) as { pushText: typeof pushText };
    const samples = [
      'Bancolombia: Compraste $500.000,00 en RESTAURANTE EL CIELO con tu T.Deb *4521',
      'Bancolombia: Compra aprobada en UBER.',
      'Nequi: Recibiste $120.000 de JUAN PEREZ.',
      'gasté 20 dólares en efectivo en un taxi',
      'Bancolombia: Se programó un débito automático de $44.900 a NETFLIX.COM para el 05/10/2026.',
      '???',
    ];
    for (const text of samples) {
      for (const language of ['es', 'en'] as const) {
        for (const pending of [1, 3]) {
          const opts = { ...base, language, pending };
          expect(bundled.pushText(text, opts), `${text} / ${language} — run npm run build:push-text`).toEqual(pushText(text, opts));
        }
      }
    }
  });
});

describe('smsIsMovement (Root, 2026-10-19: only movements from the bank go on)', () => {
  it('lets real movements through', () => {
    expect(smsIsMovement('Bancolombia: Compraste $17.686,00 en RAPPI COLOMBIA*DL con tu T.Deb *9838, el 20/06/2026 a las 15:02.')).toBe(true);
    expect(smsIsMovement('Bancolombia: Recibiste una transferencia por $37,500 de BRYAN VELEZ en tu cuenta **7145.')).toBe(true);
    expect(smsIsMovement('Bancolombia: ANDRES pagaste $71,200.00 por codigo QR desde tu cuenta *7145.')).toBe(true);
    expect(smsIsMovement('Bancolombia: Enviaste $50.000 a JUAN PEREZ desde tu cuenta *7145 el 10/09/2026.')).toBe(true);
  });

  it('lets through "COP" amounts and a message cut right after its verb (2026-10-19)', () => {
    expect(smsIsMovement('Bancolombia: Compraste COP45.990,00 en TIENDA PRUEBA con tu T.Cred *1234, el 18/10')).toBe(true);
    expect(smsIsMovement('Bancolombia: JUAN PEREZ GOMEZ pagaste')).toBe(true);
    expect(smsIsMovement('Bancolombia: Recibiste')).toBe(true);
    // The user's own name, which comes first, is not the concept.
    expect(pushText('Bancolombia: JUAN PEREZ GOMEZ pagaste', { today: '2026-10-19', language: 'es', currency: 'COP', pending: 1 }).body).toContain('Pago qr');
  });

  it('drops codes, notices and ads', () => {
    expect(smsIsMovement('Bancolombia: Tu clave dinamica es 482913. No la compartas con nadie.')).toBe(false);
    expect(smsIsMovement('Bancolombia: Ingresaste a la App Bancolombia el 19/10/2026 a las 08:12. Si no fuiste tu llama al 018000931987.')).toBe(false);
    expect(smsIsMovement('Bancolombia: Compra aprobada en UBER con tu tarjeta.')).toBe(false);
  });

  it('2026-11-10: whatever comes after "$" is always read, even with a verb we don\'t know', () => {
    expect(smsIsMovement('Bancolombia: movimiento en tu cuenta *7145 por $45,500.00 el 05/11/2026')).toBe(true);
    // An ad with "$" reaches the inbox too now (Root's rule): discarded there with one tap.
    expect(smsIsMovement('Bancolombia te presta hasta $20.000.000 con tasa preferencial. Solicitalo en la App.')).toBe(true);
    expect(smsIsMovement('Bancolombia: ANDRES FELIPE PALACIOS SARMIENTO pagaste $30,000.00 por codigo QR desde tu cuenta *7145 a la llave 0092274079 el 05/11/2026 a las 20:11. Con codigo QR es facil y de una. Dudas al 018000912345')).toBe(true);
  });

  it('audit 2026-10-26: dollars and a cut "recibiste una transferencia" go on, paying the card off does not', () => {
    expect(smsIsMovement('Bancolombia: Compraste USD29,00 en SENTRY con tu T.Cred *3333, el 17/10')).toBe(true);
    expect(smsIsMovement('Bancolombia: Juan, recibiste una transferencia')).toBe(true);
    // Cut anywhere after the verb (2026-11-10), not only right after it.
    expect(smsIsMovement('Bancolombia: Andrés, recibiste una')).toBe(true);
    expect(smsIsMovement('Bancolombia: Andrés, recibiste una transferencia de LAURA GOMEZ')).toBe(true);
    expect(pushText('Bancolombia: Andrés, recibiste una', { today: '2026-11-09', language: 'es', currency: 'COP', pending: 1 }).body).toMatch(/Transferencia recibida/i);
    expect(smsIsMovement('Bancolombia: Pagaste $22,000 en la tarjeta de credito *3195 desde la cuenta *2222, el 14/10')).toBe(false);
    expect(pushText('Bancolombia: Compraste USD29,00 en SENTRY con tu T.Cred *3333, el 17/10', { today: '2026-10-17', language: 'es', currency: 'COP', pending: 1 }).body)
      .toMatch(/29.*Sentry/);
  });

  it('ignoredMerchant: a remembered merchant, never a generic name', () => {
    expect(ignoredMerchant('Bancolombia: Compraste $6.909,00 en UBER*RIDES con tu T.Deb *1111, el 21/10', '2026-10-21', ['uber'])).toBe(true);
    expect(ignoredMerchant('Bancolombia: Compraste $6.909,00 en UBER*RIDES con tu T.Deb *1111, el 21/10', '2026-10-21', [])).toBe(false);
    expect(ignoredMerchant('Bancolombia: Transferiste $10,000 desde tu cuenta *2222 a la cuenta *4444 el 25/10', '2026-10-25', ['transferencia'])).toBe(false);
  });

  it('the bundle for ingest drops the same', async () => {
    // @ts-expect-error generated plain JS, no types
    const bundled = (await import('../../../supabase/functions/ingest/pushText.gen.js')) as { smsIsMovement: typeof smsIsMovement };
    expect(bundled.smsIsMovement('Bancolombia: Tu clave dinamica es 482913.')).toBe(false);
    expect(bundled.smsIsMovement('Bancolombia: Compraste $4.860 en OXXO con tu T.Deb *9838.')).toBe(true);
  });
});

describe('2026-11-21: a QR payment iOS cut before its verb', () => {
  // Word for word what the Shortcut sent at 9:17 (ingest logs): three readings, all cut.
  const readings = ['Bancolombia: ANDRES FELIPE PALACIOS SARMIENTO', 'Bancolombia: ANDRES FELIPE PALACIOS'];
  const full = 'Bancolombia: ANDRES FELIPE PALACIOS SARMIENTO pagaste $30,000.00 por codigo QR desde tu cuenta *7145 a la llave 0040602260 el 21/11/2026 a las 09:17. Con codigo QR es facil y de una. Dudas al 018000912345';

  it('goes to the inbox to ask for the amount, also from the deployed bundle', async () => {
    // @ts-expect-error generated plain JS, no types
    const bundled = (await import('../../../supabase/functions/ingest/pushText.gen.js')) as { smsIsMovement: typeof smsIsMovement };
    for (const r of readings) {
      expect(smsIsMovement(r)).toBe(true);
      expect(bundled.smsIsMovement(r)).toBe(true);
    }
    expect(smsIsMovement(full)).toBe(true);
  });

  it('the shorter readings are the same SMS, and the full one completes it', () => {
    expect(sameSmsReading(readings[1]!, readings[0]!)).toBe('duplicate');
    expect(sameSmsReading(full, readings[0]!)).toBe('complete');
  });

  it('another SMS of the same holder that is not the QR template stays a movement of its own (audit 2026-12-05, FIN-8)', () => {
    const transfer = 'Bancolombia: ANDRES FELIPE PALACIOS SARMIENTO recibiste $50,000.00 de JUAN en tu cuenta *7145 el 21/11/2026 a las 09:18.';
    expect(sameSmsReading(transfer, readings[0]!)).toBeNull();
  });

  it('two QR payments in a row, the first cut: the second stays its own entry (audit 2026-12-05, FIN-8)', () => {
    const later = READINGS_WINDOW_MS + 1;
    const second = full.replace('$30,000.00', '$12,500.00').replace('09:17', '09:19');
    // Seconds apart it is the same SMS read again; a minute later it is another payment.
    expect(sameSmsReading(full, readings[0]!, 3_000)).toBe('complete');
    expect(sameSmsReading(second, readings[0]!, later)).toBeNull();
    // Both cut the same way: the second "Bancolombia: NAME" is a payment too, not a repeat.
    expect(sameSmsReading(readings[0]!, readings[0]!, later)).toBeNull();
    expect(sameSmsReading(readings[1]!, readings[0]!, later)).toBeNull();
    expect(cutReading(readings[0]!)).toBe(true);
    expect(cutReading(full)).toBe(false);
  });

  it('a full SMS sent twice is still one, however late', () => {
    expect(sameSmsReading(full, full, 90_000)).toBe('duplicate');
  });

  it('a notice, a code or a sentence in lowercase is still not a movement', () => {
    expect(smsIsMovement('Bancolombia: Tu clave dinamica es')).toBe(false);
    expect(smsIsMovement('Bancolombia: ANDRES')).toBe(false);
    expect(smsIsMovement('Bancolombia: TU CLAVE ES 482913.')).toBe(false);
    expect(smsIsMovement('Bancolombia: CODIGO DE SEGURIDAD')).toBe(false);
    expect(smsIsMovement('Bancolombia: CLAVE DINÁMICA')).toBe(false);
  });
});

describe('sameSmsReading: several readings of one SMS (audit 2026-11-15, FIN-7)', () => {
  const full = 'Bancolombia: Andres pagaste $22.000 en UBER RIDES con tu T.Deb *4521.';
  const cut = 'Bancolombia: Andres pagaste';

  it('the same reading twice is one SMS', () => {
    expect(sameSmsReading(full, full)).toBe('duplicate');
    expect(sameSmsReading(cut, `${cut}\n`)).toBe('duplicate');
  });

  it('a pending full SMS and a new cut one: two entries, the cut one asks for the amount', () => {
    expect(sameSmsReading(cut, full)).toBeNull();
  });

  it('a pending cut SMS completed by the longer reading: joined', () => {
    expect(sameSmsReading(full, cut)).toBe('complete');
  });

  it('a shorter cut reading of a pending cut one is the same SMS', () => {
    expect(sameSmsReading(cut, 'Bancolombia: Andres pagaste en UBER')).toBe('duplicate');
  });

  it('a longer reading without an amount does not overwrite another movement', () => {
    expect(sameSmsReading('Bancolombia: Andres pagaste en UBER', cut)).toBeNull();
  });

  it('two readings cut after the amount, seconds apart, are one SMS (QR transfer, 2026-12-06)', () => {
    const long = 'Bancolombia: ANDRES, transferiste $43,500.00 a';
    const short = 'Bancolombia: ANDRES, transferiste $43,500.00';
    expect(sameSmsReading(short, long, 4_000)).toBe('duplicate');
    expect(sameSmsReading(long, short, 4_000)).toBe('complete');
    // A minute later the same amount again is another transfer.
    expect(sameSmsReading(short, long, 60_000)).toBeNull();
    expect(sameSmsReading(long, short, 60_000)).toBeNull();
  });

  it('two different full SMS are two entries', () => {
    expect(sameSmsReading('Bancolombia: Andres pagaste $9.000 en DIDI.', full)).toBeNull();
  });
});

describe('dailyPush (avisos diarios, 1.35.0)', () => {
  it('the morning summary says how many, never an amount, and opens the Buzón', () => {
    const many = dailyPush('inbox', { language: 'es', pending: 4 });
    expect(many.title).toBe('Tienes 4 movimientos por confirmar');
    expect(many.body).toBe('Toca para revisarlos en el Buzón.');
    expect(many.url).toBe('/?revisar=todos');
    expect(many.tag).toBe('inbox-digest');
    expect(dailyPush('inbox', { language: 'es', pending: 1 }).title).toBe('Tienes 1 movimiento por confirmar');
    expect(dailyPush('inbox', { language: 'en', pending: 2 }).title).toBe('You have 2 transactions to confirm');
  });

  it('the evening nudge opens Nuevo movimiento', () => {
    const nudge = dailyPush('nudge', { language: 'es' });
    expect(nudge.title).toBe('¿Anotaste lo de hoy?');
    expect(nudge.url).toBe('/movimientos?nuevo=1');
  });
});
