import { expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * A fake Supabase for the inbox specs (cloud-sync project, see
 * playwright.config.ts): auth, settings, and an inbox whose PATCHes are
 * recorded, so the real login, session and IndexedDB all run and nothing
 * leaves the machine.
 */

const HOST = 'http://fake-supabase.test';
const USER_ID = '00000000-0000-4000-8000-000000000040';
export const EMAIL = 'inbox-test@example.test';

export interface Entry { id: string; texto: string; origen: string; created_at: string; status: string; rule_id?: string | null }
/** Reglas del Buzón (0072), as the table stores them. */
export interface RuleRow { id: string; merchant: string; category_id: string | null; payment_method_id: string | null; auto: boolean; hits: number }

export async function fakeBackend(context: BrowserContext, entries: Entry[], opts: { consented?: boolean; rules?: RuleRow[]; transactions?: Array<Record<string, unknown>> } = {}) {
  const rules: RuleRow[] = opts.rules ?? [];
  const patches: Array<{ id: string; status: string }> = [];
  const consents: Array<Record<string, unknown>> = opts.consented === false ? [] : [{ id: 'c1' }];
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const accessToken = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER_ID, role: 'authenticated', exp })}.sig`;
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const now = new Date().toISOString();
  const settingsRow = {
    user_id: USER_ID, display_name: 'Tester', currency: 'COP', locale: 'es-CO', quincena_start_days: [10, 25],
    default_payment_method_id: null, reminder_default_days_before: 1, theme: 'system',
    onboarded_at: now, updated_at: now,
  };

  await context.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.turnstile = {
      render: (el, o) => { setTimeout(() => o.callback('test-captcha-token-' + Math.random()), 50); return 'w1'; },
      reset: () => {}, remove: () => {},
    };`,
  }));
  await context.route(`${HOST}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = {
      'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
      'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range',
    };
    const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
      route.fulfill({ status, contentType: 'application/json', headers: { ...cors, ...extra }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });

    if (url.pathname.startsWith('/auth/v1/token')) {
      return json(200, { access_token: accessToken, token_type: 'bearer', expires_in: 3600 * 24, expires_at: exp, refresh_token: 'refresh', user });
    }
    if (url.pathname.startsWith('/auth/v1/user')) return json(200, user);
    if (url.pathname.startsWith('/auth/v1/')) return json(200, {});

    const table = url.pathname.replace('/rest/v1/', '');
    if (table === 'inbox' && req.method() === 'PATCH') {
      // id=eq.<id>, or id=in.(<a>,<b>) when several lose their rule mark.
      const ids = (url.searchParams.get('id') ?? '').replace(/^eq\./, '').replace(/^in\.\((.*)\)$/, '$1').split(',');
      const id = ids[0] ?? '';
      const body = req.postDataJSON() as { status?: string; rule_id?: null };
      // claimEntry: only while it's still pending, and it answers with the rows it took.
      const onlyPending = url.searchParams.get('status') === 'eq.pending';
      const taken = entries.filter((e) => ids.includes(e.id) && (!onlyPending || e.status === 'pending'));
      if (body.status) patches.push({ id, status: body.status });
      for (const r of taken) {
        if (body.status) r.status = body.status;
        if ('rule_id' in body) r.rule_id = body.rule_id;
      }
      if (url.searchParams.has('select')) return json(200, taken.map((r) => ({ id: r.id })));
      return route.fulfill({ status: 204, headers: cors, body: '' });
    }
    if (table === 'inbox_rules') {
      if (req.method() === 'GET') return json(200, rules);
      if (req.method() === 'POST') {
        const b = req.postDataJSON() as Omit<RuleRow, 'id' | 'hits'>;
        const old = rules.find((r) => r.merchant === b.merchant);
        const row: RuleRow = { id: old?.id ?? `r-${rules.length + 1}`, hits: old?.hits ?? 0, merchant: b.merchant, category_id: b.category_id, payment_method_id: b.payment_method_id, auto: b.auto };
        if (old) Object.assign(old, row); else rules.push(row);
        return json(201, row);
      }
      if (req.method() === 'DELETE') {
        const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
        rules.splice(rules.findIndex((r) => r.id === id), 1);
        return route.fulfill({ status: 204, headers: cors, body: '' });
      }
    }
    if (req.method() === 'GET' || req.method() === 'HEAD') {
      const rows = table === 'settings' ? [settingsRow]
        : table === 'inbox' ? entries.filter((e) => e.status === 'pending')
        : table === 'consents' ? consents
        : table === 'transactions' ? opts.transactions ?? []
        : [];
      return json(200, req.method() === 'HEAD' ? '' : rows, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }
    if (req.method() === 'POST' && table === 'inbox') {
      // "Compartir a Step up": the shared text becomes a pending entry.
      const body = req.postDataJSON() as { texto: string; origen: string };
      const row = { id: `e-shared-${entries.length}`, texto: body.texto, origen: body.origen, created_at: new Date().toISOString(), status: 'pending' };
      entries.push(row);
      const single = (req.headers()['accept'] ?? '').includes('pgrst.object');
      return json(201, single ? { id: row.id } : [{ id: row.id }]);
    }
    if (req.method() === 'POST') {
      if (table === 'consents') consents.push(req.postDataJSON() as Record<string, unknown>);
      return route.fulfill({ status: 201, headers: cors, body: '' });
    }
    if (req.method() === 'DELETE') return route.fulfill({ status: 204, headers: cors, body: '' });
    return json(405, {});
  });
  return { patches, consents, rules };
}

export function inbox(): Entry[] {
  const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  return [
    { id: 'e-cielo', texto: 'Bancolombia: Compraste $500.000,00 en RESTAURANTE EL CIELO con tu T.Deb', origen: 'sms', created_at: at(1), status: 'pending' },
    { id: 'e-uber', texto: 'Bancolombia: Compra aprobada en UBER.', origen: 'sms', created_at: at(60), status: 'pending' },
  ];
}

export async function signIn(page: Page) {
  await page.goto('');
  // Step by step (2026-12-10): the email, Continuar, then the password.
  await page.getByLabel('Correo').fill(EMAIL);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Contraseña', { exact: true }).fill('clave-actual-123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Ajustes' })).toBeVisible({ timeout: 15_000 });
}


/** Desktop: the same login, waiting for the sidebar instead of the tab bar. */
export async function signInDesktop(page: Page) {
  await page.goto('');
  await page.getByLabel('Correo').fill(EMAIL);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Contraseña', { exact: true }).fill('clave-actual-123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Barra lateral' })).toBeVisible({ timeout: 15_000 });
}
