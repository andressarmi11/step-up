import { describe, expect, it } from 'vitest';
import {
  LIMITS, capRefusal, duplicateSince, isRefusal, pushChannel, pushLanguage, pushMessage, readJsonBody,
  subscriptionGone, validateInput,
} from './policy';

describe('ingest: reading the POST body', () => {
  it('takes the three string fields and ignores anything else', () => {
    expect(readJsonBody('{"token":"k","texto":"gasté 5 mil","origen":"sms","x":1}'))
      .toEqual({ token: 'k', texto: 'gasté 5 mil', origen: 'sms' });
    expect(readJsonBody('{"token":5,"texto":["a"]}')).toEqual({ token: undefined, texto: undefined, origen: undefined });
  });
  it('refuses what is not a JSON object', () => {
    for (const raw of ['nope', 'null', '[1]', '"texto"']) {
      const r = readJsonBody(raw);
      expect(isRefusal(r) && r.status).toBe(400);
    }
  });
  it('refuses a body over the cap before parsing', () => {
    const r = readJsonBody('x'.repeat(LIMITS.maxBodyBytes + 1));
    expect(isRefusal(r) && r.status).toBe(413);
  });
});

describe('ingest: validating the input', () => {
  it('needs a token (401) and a text (400)', () => {
    expect(validateInput({ texto: 'a' })).toMatchObject({ status: 401 });
    expect(validateInput({ token: ' ', texto: 'a' })).toMatchObject({ status: 401 });
    expect(validateInput({ token: 'k', texto: '  ' })).toMatchObject({ status: 400 });
  });
  it('caps the text at 2.000 characters', () => {
    expect(validateInput({ token: 'k', texto: 'a'.repeat(2000) })).not.toHaveProperty('status');
    expect(validateInput({ token: 'k', texto: 'a'.repeat(2001) })).toMatchObject({ status: 400 });
  });
  it('trims, and an unknown origin is "atajo"', () => {
    expect(validateInput({ token: ' k ', texto: ' hola ', origen: 'sms' })).toEqual({ token: 'k', texto: 'hola', origen: 'sms' });
    expect(validateInput({ token: 'k', texto: 'hola', origen: 'otro' })).toMatchObject({ origen: 'atajo' });
    expect(validateInput({ token: 'k', texto: 'hola' })).toMatchObject({ origen: 'atajo' });
  });
});

describe('ingest: duplicates and caps', () => {
  it('the same text within 2 minutes is the same message', () => {
    const now = Date.parse('2026-11-16T12:00:00Z');
    expect(duplicateSince(now)).toBe('2026-11-16T11:58:00.000Z');
  });
  it('20 rows in the last minute or 300 pending stop new ones', () => {
    expect(capRefusal(19, 299)).toBeNull();
    expect(capRefusal(20, 0)).toMatchObject({ status: 429 });
    expect(capRefusal(0, 300)).toMatchObject({ status: 429 });
  });
});

describe('ingest: the notification', () => {
  it('one tag per entry, and it opens that entry', () => {
    expect(pushMessage('abc', { title: 'Gasto', body: '$ 5.000' }))
      .toEqual({ title: 'Gasto', body: '$ 5.000', tag: 'inbox-abc', url: '/?revisar=abc' });
  });
  it('Android (fcm:) or the browser', () => {
    expect(pushChannel('fcm:token')).toBe('fcm');
    expect(pushChannel('https://web.push.apple.com/x')).toBe('webpush');
  });
  it('English only when asked; gone subscriptions are 404/410', () => {
    expect(pushLanguage('en')).toBe('en');
    expect(pushLanguage(null)).toBe('es');
    expect(pushLanguage('fr')).toBe('es');
    expect(subscriptionGone(410)).toBe(true);
    expect(subscriptionGone(404)).toBe(true);
    expect(subscriptionGone(500)).toBe(false);
    expect(subscriptionGone(undefined)).toBe(false);
  });
});
