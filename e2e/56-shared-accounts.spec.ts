import { test, expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * Cuentas compartidas (docs/COMPARTIDAS.md), end to end against a fake
 * server that keeps the accounts in memory and answers the shared_* RPCs
 * like migration 0022 does: create an account and its invite link, the
 * others join with the link, an expense split between three, "tu parte" lands in
 * Movimientos, settle up, and leave. Desktop in Spanish, phone in English.
 *
 * Runs in the cloud-sync project (a build pointed at a fake `.test`
 * Supabase, see playwright.config.ts), so the real login, session,
 * IndexedDB and sync all run and nothing leaves the machine.
 */

const HOST = 'http://fake-supabase.test';
const USER_ID = '00000000-0000-4000-8000-000000000056';
const EMAIL = 'shared-test@example.test';

interface Member {
  id: string; user_id: string | null; email: string | null; display_name: string; role: string; status: string;
  pay_info?: { bank: string; account_type: string; number: string } | null;
  /** Migration 0036: every account, as shared_pay_accounts returns it. */
  pay_accounts?: { bank: string; accountType: string; number: string; swift?: string }[];
}
interface Expense {
  id: string; concept: string; category_key: string; amount: number; currency: string; paid_by: string | null;
  kind?: string;
  split_mode: string; date: string; created_at: string; splits: Array<{ member_id: string; amount: number; pct?: number | null }>;
  category_name?: string | null; original_currency?: string | null; original_amount?: number | null; fx_rate?: number | null;
  recurring_id?: string | null;
  mine?: boolean;
  /** Migration 0039: whoever wrote it down, the only one who deletes it. */
  created_by?: string | null;
}
interface Recurring {
  id: string; concept: string; frequency: string; start_date: string; next_date: string;
  /** Migration 0039: what the next ones will be written with, and whether I created it. */
  amount?: number; currency?: string; paid_by?: string | null; split_mode?: string; kind?: string;
  category_key?: string; category_name?: string | null; splits?: Expense['splits']; mine?: boolean;
}
interface Settlement {
  id: string; from: string; to: string; amount: number; currency: string; method: string; date: string; created_at: string;
  /** Migration 0039: only valid with the debts simplified. */
  simplified?: boolean;
}
interface Group {
  id: string; name: string; type: string; currency: string; invite_code: string; created_at: string;
  members: Member[]; expenses: Expense[]; settlements: Settlement[]; recurring: Recurring[];
  simplify_debts?: boolean;
  settle_currency?: string | null; settle_rates?: Record<string, number>; settle_since?: string | null;
  settle_day?: number | null;
  /** Migration 0069: its freezes; to null = frozen now. */
  freezes?: Array<{ id: string; from: string; to: string | null; frozen_by: string | null; thawed_by: string | null }>;
}

/** Migration 0069: strictly between the day it was frozen and the day it was thawed. */
const dormantOn = (g: Group, date: string) => (g.freezes ?? []).some((f) => date > f.from && (f.to === null || date < f.to));

class FakeShared {
  groups: Group[] = [];
  calls: string[] = [];
  private n = 0;
  id(prefix: string) { this.n += 1; return `${prefix}-${this.n}`; }
  me(g: Group) { return g.members.find((m) => m.user_id === USER_ID)!; }

  snapshot() {
    return {
      groups: this.groups
        .filter((g) => g.members.some((m) => m.user_id === USER_ID && m.status === 'active'))
        .map((g) => ({
          ...g, me_id: this.me(g).id,
          // Like 0069's snapshot: what fell on frozen days apart, no repeats while frozen.
          expenses: g.expenses.filter((e) => !dormantOn(g, e.date)),
          dormant: g.expenses.filter((e) => dormantOn(g, e.date)),
          recurring: (g.freezes ?? []).some((f) => f.to === null) ? [] : g.recurring,
          freezes: [...(g.freezes ?? [])].reverse(),
        })),
      invites: [],
    };
  }

  /** Someone opens the account's link (/u/<code>) and joins. */
  join(code: string, name: string) {
    const g = this.groups.find((x) => x.invite_code === code)!;
    g.members.push({ id: this.id('m'), user_id: `user-${name}`, email: null, display_name: name, role: 'member', status: 'active' });
  }

  call(fn: string, a: Record<string, unknown>): { status: number; body: unknown } {
    this.calls.push(fn);
    const now = new Date().toISOString();
    const group = (id: unknown) => this.groups.find((g) => g.id === id)!;
    switch (fn) {
      case 'shared_snapshot': return { status: 200, body: this.snapshot() };
      case 'shared_pay_accounts': return {
        status: 200,
        body: Object.fromEntries(this.groups.flatMap((g) => g.members).filter((m) => m.pay_accounts?.length).map((m) => [m.id, m.pay_accounts])),
      };
      case 'shared_create_group': {
        const g: Group = {
          id: this.id('g'), name: String(a.p_name), type: String(a.p_type), currency: String(a.p_currency),
          invite_code: 'ABCD2345', created_at: now, expenses: [], settlements: [], recurring: [],
          members: [{ id: this.id('m'), user_id: USER_ID, email: EMAIL, display_name: String(a.p_display_name), role: 'admin', status: 'active' }],
        };
        this.groups.push(g);
        return { status: 200, body: g.id };
      }
      case 'shared_add_expense':
      case 'shared_add_movement': {
        const g = group(a.p_group);
        // Migration 0035: p_paid_by null is the account's own fund, with no splits.
        const fund = a.p_paid_by == null;
        const splits = fund ? [] : a.p_splits as Expense['splits'];
        const sum = splits.reduce((s, x) => s + x.amount, 0);
        if (!fund && sum !== a.p_amount) return { status: 400, body: { code: 'P0001', message: 'shared:bad_split' } };
        const e: Expense = {
          id: this.id('e'), concept: String(a.p_concept), category_key: String(a.p_category_key), amount: Number(a.p_amount),
          currency: (a.p_currency as string) ?? g.currency, paid_by: fund ? null : String(a.p_paid_by), split_mode: String(a.p_split_mode), date: String(a.p_date), created_at: now, splits,
          kind: (a.p_kind as string) ?? 'expense',
          category_name: (a.p_category_name as string) ?? null, original_currency: (a.p_original_currency as string) ?? null,
          original_amount: (a.p_original_amount as number) ?? null, fx_rate: (a.p_fx_rate as number) ?? null, recurring_id: null,
          mine: true, created_by: USER_ID,
        };
        if (a.p_repeat && a.p_repeat !== 'none') {
          const r: Recurring = {
            id: this.id('r'), concept: e.concept, frequency: String(a.p_repeat), start_date: e.date, next_date: '2099-01-01',
            amount: e.amount, currency: e.currency, paid_by: e.paid_by, split_mode: e.split_mode, kind: e.kind,
            category_key: e.category_key, category_name: e.category_name, splits, mine: true,
          };
          g.recurring.push(r);
          e.recurring_id = r.id;
        }
        g.expenses.push(e);
        return { status: 200, body: e.id };
      }
      // Migrations 0032 and 0035: only whoever wrote it down edits it, with its type.
      case 'shared_edit_movement': {
        const e = this.groups.flatMap((g) => g.expenses).find((x) => x.id === a.p_expense)!;
        if (!e.mine) return { status: 400, body: { code: '42501', message: 'shared:not_creator' } };
        const fund = a.p_paid_by == null;
        const splits = fund ? [] : a.p_splits as Expense['splits'];
        if (!fund && splits.reduce((s, x) => s + x.amount, 0) !== a.p_amount) return { status: 400, body: { code: 'P0001', message: 'shared:bad_split' } };
        Object.assign(e, {
          concept: String(a.p_concept), category_key: String(a.p_category_key), category_name: (a.p_category_name as string) ?? null,
          amount: Number(a.p_amount), currency: String(a.p_currency), paid_by: fund ? null : String(a.p_paid_by), split_mode: String(a.p_split_mode),
          date: String(a.p_date), splits, original_currency: null, original_amount: null, fx_rate: null, kind: String(a.p_kind ?? 'expense'),
        });
        return { status: 200, body: e.id };
      }
      // Migration 0039: from now on, only whoever created it.
      case 'shared_edit_recurring': {
        const r = this.groups.flatMap((g) => g.recurring).find((x) => x.id === a.p_recurring)!;
        if (!r.mine) return { status: 400, body: { code: '42501', message: 'shared:not_creator' } };
        Object.assign(r, {
          concept: String(a.p_concept), category_key: String(a.p_category_key), amount: Number(a.p_amount), currency: String(a.p_currency),
          paid_by: (a.p_paid_by as string | null) ?? null, split_mode: String(a.p_split_mode), kind: String(a.p_kind ?? 'expense'),
          splits: a.p_paid_by == null ? [] : a.p_splits as Expense['splits'],
        });
        return { status: 200, body: r.id };
      }
      case 'shared_set_settle_currency': {
        const g = group(a.p_group);
        const cur = (a.p_currency as string | null) ?? null;
        // Migration 0039: payments made in the single currency hold it in place.
        if (g.settle_currency && cur !== g.settle_currency && g.settlements.some((x) => x.simplified && x.currency === g.settle_currency)) {
          return { status: 400, body: { code: '22023', message: 'shared:simplified_payments' } };
        }
        // Today's rate, as fx_rates would give it: 1 USD = 4.000 COP.
        Object.assign(g, cur
          ? { simplify_debts: true, settle_currency: cur, settle_rates: cur === 'COP' ? { USD: 4000 } : { COP: 0.00025 }, settle_since: now.slice(0, 10) }
          : { settle_currency: null, settle_rates: {}, settle_since: null });
        return { status: 204, body: null };
      }
      case 'shared_set_simplify': {
        if (a.p_on !== true && group(a.p_group).settlements.some((x) => x.simplified)) {
          return { status: 400, body: { code: '22023', message: 'shared:simplified_payments' } };
        }
        group(a.p_group).simplify_debts = a.p_on === true;
        return { status: 204, body: null };
      }
      // Migration 0055: any active member sets the day the account settles up.
      case 'shared_set_settle_day': {
        group(a.p_group).settle_day = (a.p_day as number | null) ?? null;
        return { status: 204, body: null };
      }
      case 'shared_materialize': return { status: 200, body: 0 };
      // Migration 0069: any active member freezes or thaws, from their day.
      case 'shared_freeze': {
        const g = group(a.p_group);
        if ((g.freezes ?? []).some((f) => f.to === null)) return { status: 400, body: { code: '22023', message: 'shared:frozen' } };
        g.freezes = [...(g.freezes ?? []), { id: this.id('f'), from: String(a.p_today), to: null, frozen_by: this.me(g).id, thawed_by: null }];
        return { status: 204, body: null };
      }
      case 'shared_thaw': {
        const g = group(a.p_group);
        const f = (g.freezes ?? []).find((x) => x.to === null);
        if (f && f.from === a.p_today) g.freezes = g.freezes!.filter((x) => x !== f);
        else if (f) Object.assign(f, { to: String(a.p_today), thawed_by: this.me(g).id });
        return { status: 204, body: null };
      }
      case 'shared_stop_recurring': {
        for (const g of this.groups) g.recurring = g.recurring.filter((r) => r.id !== a.p_recurring);
        return { status: 204, body: null };
      }
      case 'shared_settle': {
        const g = group(a.p_group);
        const s: Settlement = {
          id: this.id('s'), from: String(a.p_from), to: String(a.p_to), amount: Number(a.p_amount), currency: (a.p_currency as string) ?? g.currency,
          method: String(a.p_method), date: String(a.p_date), created_at: now,
          // The fake doesn't add up balances: with the account simplified, every payment counts as one that needs it.
          simplified: g.simplify_debts === true,
        };
        g.settlements.push(s);
        return { status: 200, body: s.id };
      }
      case 'shared_preview': {
        const g = this.groups.find((x) => x.invite_code === a.p_code);
        if (!g) return { status: 200, body: null };
        const live = g.members.filter((m) => m.status === 'active');
        return { status: 200, body: { id: g.id, name: g.name, type: g.type, member_count: live.length, already_member: live.some((m) => m.user_id === USER_ID) } };
      }
      case 'shared_join': {
        const g = this.groups.find((x) => x.invite_code === a.p_code);
        if (!g) return { status: 404, body: { code: 'P0002', message: 'shared:bad_code' } };
        // Migration 0058: who left or was taken out comes back only invited.
        const mine = g.members.find((m) => m.user_id === USER_ID);
        if (mine?.status === 'left') return { status: 403, body: { code: '42501', message: 'shared:removed' } };
        if (mine) { mine.status = 'active'; return { status: 200, body: g.id }; }
        g.members.push({ id: this.id('m'), user_id: USER_ID, email: null, display_name: String(a.p_display_name), role: 'member', status: 'active' });
        return { status: 200, body: g.id };
      }
      case 'shared_leave': {
        const g = group(a.p_group);
        const me = this.me(g);
        me.status = 'left';
        // Migration 0039: what I paid stops repeating.
        g.recurring = g.recurring.filter((r) => r.paid_by !== me.id);
        return { status: 204, body: null };
      }
      case 'shared_remove_member': {
        const g = group(a.p_group);
        const m = g.members.find((x) => x.id === a.p_member)!;
        m.status = 'left';
        m.email = null;
        return { status: 204, body: null };
      }
      case 'shared_regenerate_code': {
        const g = group(a.p_group);
        g.invite_code = 'NEWC0DE9';
        return { status: 200, body: g.invite_code };
      }
      case 'shared_invite': {
        const g = group(a.p_group);
        const m = g.members.find((x) => x.user_id === a.p_contact)!;
        if (m.status !== 'active') m.status = 'pending';
        return { status: 200, body: m.id };
      }
      default: return { status: 404, body: { code: 'PGRST202', message: `Could not find the function ${fn}` } };
    }
  }
}

async function fakeBackend(context: BrowserContext, shared: FakeShared) {
  const pushed: Array<Record<string, unknown>> = [];
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const accessToken = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER_ID, role: 'authenticated', exp })}.sig`;
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const now = new Date().toISOString();
  const settingsRow = {
    user_id: USER_ID, display_name: 'Andrés', currency: 'COP', locale: 'es-CO', quincena_start_days: [10, 25],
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

    const path = url.pathname.replace('/rest/v1/', '');
    if (path.startsWith('rpc/shared_')) {
      const r = shared.call(path.slice(4), (req.postDataJSON() ?? {}) as Record<string, unknown>);
      if (r.status === 204) return route.fulfill({ status: 204, headers: cors, body: '' });
      return json(r.status, r.body);
    }
    if (req.method() === 'GET' || req.method() === 'HEAD') {
      const rows = path === 'settings' ? [settingsRow] : path === 'consents' ? [{ id: 'c1' }] : [];
      return json(200, req.method() === 'HEAD' ? '' : rows, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }
    if (req.method() === 'POST') {
      if (path === 'transactions') {
        const body = req.postDataJSON() as unknown;
        pushed.push(...(Array.isArray(body) ? body : [body]) as Array<Record<string, unknown>>);
      }
      return route.fulfill({ status: 201, headers: cors, body: '' });
    }
    if (req.method() === 'DELETE') return route.fulfill({ status: 204, headers: cors, body: '' });
    return json(405, {});
  });
  return { pushed };
}

async function signIn(page: Page, sidebar: boolean) {
  await page.goto('');
  await page.getByLabel(/^(Correo|Email)$/).fill(EMAIL);
  // Step by step (2026-12-10): Continuar, then the password.
  await page.getByRole('button', { name: /^(Continuar|Continue)$/ }).click();
  await page.getByLabel(/^(Contraseña|Password)$/).fill('clave-actual-123');
  await page.getByRole('button', { name: /^(Entrar|Sign in)$/ }).click();
  if (sidebar) await expect(page.getByRole('complementary', { name: 'Barra lateral' })).toBeVisible({ timeout: 15_000 });
  else await expect(page.getByRole('link', { name: /^(Ajustes|Settings)$/ })).toBeVisible({ timeout: 15_000 });
}

test('desktop, Spanish: create, split 40/30/30, settle and leave', async ({ page, context }) => {
  const shared = new FakeShared();
  const { pushed } = await fakeBackend(context, shared);
  await signIn(page, true);

  // The sidebar has Compartidas between Análisis and Ajustes.
  const nav = page.getByRole('navigation', { name: /navegación/i });
  await expect(nav.getByRole('link')).toHaveText(['Inicio', 'Análisis', 'Compartidas', 'Ajustes']);
  await nav.getByRole('link', { name: 'Compartidas' }).click();
  await expect(page).toHaveURL(/\/compartidas$/);
  await expect(page.getByText('Divide gastos con amigos, pareja o roommates.')).toBeVisible();

  // New account. There's no email invite: only the app's link.
  await page.getByRole('button', { name: '+ Nueva cuenta' }).click();
  const create = page.getByRole('dialog', { name: 'Nueva cuenta compartida' });
  await create.getByLabel('Nombre de la cuenta').fill('Viaje a Cartagena');
  await expect(create.getByRole('textbox')).toHaveCount(1);
  await create.getByRole('button', { name: 'Crear cuenta' }).click();

  // Straight to Invitar: the link is on this app's own domain.
  const invite = page.getByRole('dialog', { name: 'Invitar amigos' });
  await expect(invite.getByTestId('invite-link')).toHaveText('localhost:5174/step-up/u/ABCD2345');
  await expect(invite.getByRole('button', { name: 'WhatsApp' })).toBeVisible();
  await expect(invite.getByRole('textbox')).toHaveCount(0);
  await invite.getByRole('button', { name: 'Listo' }).click();
  await expect(invite).toBeHidden();

  // They join; the account reads the cloud again when it opens.
  shared.join('ABCD2345', 'Sofía');
  shared.join('ABCD2345', 'Mateo');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Viaje a Cartagena' })).toBeVisible();
  await expect(page.getByText('3 personas').first()).toBeVisible();

  // An expense of 120.000, first by percent (live check), then 40/30/30 exact.
  await page.getByRole('button', { name: '+ Agregar gasto' }).click();
  const exp = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await exp.getByLabel('Valor').fill('120000');
  await exp.getByLabel('Concepto').fill('Hotel');
  // Who paid and the split stay folded: by default I paid, in equal parts.
  await expect(exp.getByTestId('split-summary')).toHaveText('Pagaste tú · Partes iguales ▾');
  await expect(exp.getByRole('tab', { name: 'Porcentaje' })).toHaveCount(0);
  await exp.getByTestId('split-summary').click();
  await exp.getByRole('tab', { name: 'Porcentaje' }).click();
  await exp.getByRole('button', { name: 'Más · Tú' }).click();
  await expect(exp.getByTestId('split-status')).toContainText('%');
  await exp.getByRole('tab', { name: 'Exacto' }).click();
  await exp.getByRole('button', { name: 'Menos · Sofía' }).click();
  await exp.getByRole('button', { name: 'Menos · Mateo' }).click();
  await expect(exp.getByTestId('split-status')).toContainText('Falta asignar');
  await exp.getByRole('button', { name: 'Más · Tú' }).click();
  await exp.getByRole('button', { name: 'Más · Tú' }).click();
  await expect(exp.getByTestId('split-status')).toHaveText('Cuadra con el total');
  await exp.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(exp).toBeHidden();
  expect(shared.groups[0]!.expenses[0]!.splits.map((s) => s.amount)).toEqual([60_000, 30_000, 30_000]);

  // In Movimientos: the hotel whole, as I paid it, and (not simplified) one
  // row per person with what each owes me this month (1.27.1, audit F4).
  await expect(page.getByTestId('shared-expenses')).toContainText('Hotel');
  await page.getByRole('link', { name: 'Inicio' }).click();
  const rows = page.getByTestId('tx-table-row');
  await expect(rows.filter({ hasText: 'Hotel' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Hotel' })).toContainText('120.000');
  await expect(rows.filter({ hasText: 'Hotel' }).first().getByRole('img', { name: 'Compartido' })).toBeVisible();
  await expect.poll(() => pushed.filter((r) => r.shared_kind).map((r) => `${r.shared_kind}:${r.amount}:${r.status}`).sort())
    .toEqual(['reimbursement:30000:pending', 'reimbursement:30000:pending', 'share:120000:paid']);
  // What they owe me falls due on my next pay day after this month
  // (1.27.0), so it's in a coming period, not this one.
  const due = String(pushed.find((r) => r.shared_kind === 'reimbursement')!.date);
  expect(due > new Date().toISOString().slice(0, 10)).toBe(true);
  const owed = rows.filter({ hasText: 'Sofía te debe' });
  for (let i = 0; i < 4 && !(await owed.count()); i++) await page.getByRole('button', { name: /siguiente/i }).first().click();
  await expect(owed).toContainText('30.000');
  await expect(rows.filter({ hasText: 'Mateo te debe' })).toContainText('30.000');
  // Tapping that row opens the account.
  await owed.click();
  await expect(page).toHaveURL(/compartidas\/.+/);

  // Settle with Sofía: she paid her 30.000.
  await page.getByRole('link', { name: 'Compartidas' }).click();
  await page.getByRole('button', { name: 'Saldar · Sofía' }).click();
  const settle = page.getByRole('dialog', { name: 'Saldar cuentas' });
  await expect(settle.getByText('Sofía te paga')).toBeVisible();
  await settle.getByRole('button', { name: 'Registrar pago' }).click();
  // Money between two people: asked first, with what's left (DIALOGOS.md 2b).
  const sure = page.getByRole('alertdialog', { name: /^¿Registrar que Sofía te pagó/ });
  await expect(sure).toContainText('Saldo que queda');
  await sure.getByRole('button', { name: 'Registrar pago' }).click();
  await expect(settle).toBeHidden();
  await expect(page.getByTestId('shared-balance-row').filter({ hasText: 'Sofía' })).toContainText('A paz y salvo');

  // Mateo still owes: leaving isn't allowed yet.
  await page.getByRole('button', { name: 'Salir', exact: true }).click();
  await expect(page.getByText('Salda tus cuentas antes de salir')).toBeVisible();
  expect(shared.calls).not.toContain('shared_leave');

  await page.getByRole('button', { name: 'Saldar · Mateo' }).click();
  await page.getByRole('dialog', { name: 'Saldar cuentas' }).getByRole('button', { name: 'Registrar pago' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Registrar pago' }).click();
  await page.getByRole('button', { name: 'Salir', exact: true }).click();
  await page.getByRole('alertdialog', { name: '¿Salir de Viaje a Cartagena?' }).getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByText('Saliste de Viaje a Cartagena')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Viaje a Cartagena' })).toBeHidden();
});

test('phone, English: the + sheet, pick an account, my share', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('step-up:language', 'en'));
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);

  // Seed an account with two people already in it.
  shared.call('shared_create_group', {
    p_name: 'Apartment', p_type: 'hogar', p_currency: 'COP', p_display_name: 'Andrés',
  });
  shared.join('ABCD2345', 'Vale');

  // Inicio's header has the door to shared accounts; nothing owed, no dot.
  await expect(page.getByTestId('shared-header-button')).toBeVisible();
  await expect(page.getByTestId('shared-dot')).toHaveCount(0);

  // The account is read once (opening Compartidas), then back to Inicio.
  await page.goto('compartidas');
  await expect(page.getByText('Apartment').first()).toBeVisible();
  await page.goto('');

  // The + sheet has a "Split" pill: the account is picked on its own page
  // inside the sheet, and what's typed stays (Root, 2026-10-19 and 2026-12-10).
  await page.getByRole('button', { name: 'Add transaction' }).click();
  const sheet = page.getByRole('dialog', { name: 'New expense' });
  await sheet.getByLabel('Amount').fill('80000');
  await sheet.getByLabel('Description').fill('Groceries');
  await sheet.getByRole('button', { name: 'Split', exact: true }).click();
  await sheet.getByRole('radio', { name: 'Apartment' }).click();
  await expect(sheet.getByTestId('move-group')).toHaveText('Apartment');
  await expect(sheet.getByLabel('Amount')).toHaveValue('80.000');

  // Equal split, live status.
  await expect(sheet.getByTestId('split-summary')).toHaveText('You paid · Split equally ▾');
  await sheet.getByTestId('split-summary').click();
  await expect(sheet.getByTestId('split-status')).toHaveText(/40\.000 each$/);
  await sheet.getByRole('button', { name: 'Save expense' }).click();
  await expect(sheet).toBeHidden();

  // On the account: Vale owes me 40.000; the overlay covers the tab bar.
  await page.goto('compartidas/g-1');
  await expect(page.getByTestId('shared-overlay')).toBeVisible();
  await expect(page.getByTestId('shared-hero')).toContainText('40.000');
  // Esencial: the hero's Settle opens Balances (and hides there, the rows have their own).
  await page.getByTestId('shared-hero').getByRole('button', { name: 'Settle' }).click();
  await expect(page.getByRole('tab', { name: 'Balances' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('shared-hero').getByRole('button', { name: 'Settle' })).toHaveCount(0);
  await expect(page.getByTestId('shared-balance-row')).toContainText(/Owes you \$\s?40\.000/);

  // Nothing in the page is wider than the phone.
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(390);
});

test('an invite link: see the account, then join', async ({ page, context }) => {
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  // Someone else's account, with its link.
  shared.groups.push({
    id: 'g-casa', name: 'Casa Chapinero', type: 'hogar', currency: 'COP', invite_code: 'ZXCV7890', created_at: new Date().toISOString(),
    expenses: [], settlements: [], recurring: [],
    members: [{ id: 'm-leo', user_id: 'user-leo', email: null, display_name: 'Leo', role: 'admin', status: 'active' }],
  });
  await signIn(page, true);

  await page.goto('u/NOPE1234');
  await expect(page.getByText('Este enlace de invitación no es válido o ya no existe.')).toBeVisible();

  await page.goto('u/ZXCV7890');
  await expect(page.getByTestId('join-group-name')).toHaveText('Casa Chapinero');
  await page.getByRole('button', { name: 'Unirme' }).click();
  await expect(page).toHaveURL(/\/compartidas\/g-casa$/);
  await expect(page.getByRole('heading', { name: 'Casa Chapinero' })).toBeVisible();
  expect(shared.groups[0]!.members.map((m) => m.display_name)).toEqual(['Leo', 'Andrés']);
});

test('phone: an expense in dollars, in my own category, every month', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // The day's rate: 1 USD = 4.000 COP.
  await page.route('https://open.er-api.com/**', (route) => route.fulfill({
    json: { result: 'success', base_code: 'COP', rates: { COP: 1, USD: 0.00025, EUR: 0.000227 } },
  }));
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);
  shared.call('shared_create_group', { p_name: 'Casa', p_type: 'hogar', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Vale');

  // A category of my own, which the old list of seven never offered.
  await page.evaluate(async () => {
    const open = indexedDB.open('myfinance_v1');
    const dbh: IDBDatabase = await new Promise((ok, ko) => { open.onsuccess = () => ok(open.result); open.onerror = () => ko(open.error); });
    const store = dbh.transaction('categories', 'readwrite').objectStore('categories');
    store.put({ id: 'c-streaming', name: 'Streaming', icon: 'other', color: '#8A5CF6', kind: 'expense', isArchived: false, sortOrder: 99, updatedAt: new Date().toISOString() });
    await new Promise((ok) => { store.transaction.oncomplete = ok; });
  });

  await page.goto('compartidas/g-1/gasto');
  // The + sheet over the account: the currencies wait behind its details.
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await expect(sheet.getByTestId('move-group')).toHaveText('Casa');
  await expect(page.getByRole('group', { name: 'Moneda' })).toHaveCount(0);
  // The currency is the symbol beside the amount: it opens its own page.
  await sheet.getByTestId('move-currency').click();
  await page.getByRole('group', { name: 'Moneda' }).getByRole('button', { name: /USD/ }).click();
  await page.getByLabel('Valor').fill('20');
  await expect(page.getByText(/≈ \$\s?80\.000/)).toBeVisible();
  await page.getByLabel('Concepto').fill('Netflix');
  // Three categories and "Ver más", like a normal movement; mine is past the cut.
  const cats = page.getByRole('group', { name: 'Categoría' });
  await expect(cats.getByRole('button', { name: 'Streaming' })).toHaveCount(0);
  await cats.getByRole('button', { name: 'Ver más' }).click();
  await cats.getByRole('button', { name: 'Streaming' }).click();
  // "Se repite cada mes", like the +.
  await page.getByTestId('move-repeat').click();
  await page.getByRole('radio', { name: 'Cada mes' }).click();
  await page.getByRole('button', { name: 'Listo' }).click();
  await page.getByTestId('split-summary').click();
  await expect(page.getByTestId('split-status')).toHaveText(/\$\s?10 por persona$/);
  await page.getByRole('button', { name: 'Guardar recurrente' }).click();

  // It stays in dollars in the account, in cents (10 each), with my category and the rule.
  await expect(page).toHaveURL(/\/compartidas\/g-1$/);
  const e = shared.groups[0]!.expenses[0]!;
  expect(e).toMatchObject({
    amount: 2_000, currency: 'USD', category_key: 'otros', category_name: 'Streaming', original_currency: null,
  });
  expect(e.splits.map((x) => x.amount)).toEqual([1_000, 1_000]);
  expect(shared.groups[0]!.recurring.map((r) => r.frequency)).toEqual(['monthly']);
  await expect(page.getByTestId('shared-hero')).toContainText(/\$\s?10 USD/);

  // The list says so; "Dejar de repetir" stops it and the expense stays.
  const list = page.getByTestId('shared-expenses');
  await expect(list).toContainText('Netflix');
  await expect(list).toContainText(/USD · Mensual/);
  await list.getByRole('button', { name: /Netflix/ }).click();
  await list.getByRole('button', { name: 'Dejar de repetir' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Dejar de repetir' }).click();
  await expect(page.getByText('Ya no se repite')).toBeVisible();
  expect(shared.groups[0]!.recurring).toEqual([]);
  await expect(list).toContainText('Netflix');
  expect(shared.calls).toContain('shared_materialize');

  // Vale owes me 10 USD, settled in dollars.
  await page.goto('compartidas/g-1?tab=saldos');
  const row = page.getByTestId('shared-balance-row').filter({ hasText: 'Vale' });
  await expect(row).toContainText(/Te debe \$\s?10 USD/);
  await row.getByRole('button', { name: /Saldar/ }).click();
  await expect(page).toHaveURL(/saldar\/.+\?moneda=USD$/);
  await page.getByRole('button', { name: 'Registrar pago' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Registrar pago' }).click();
  await expect(row).toContainText('A paz y salvo');
  expect(shared.groups[0]!.settlements[0]).toMatchObject({ amount: 1_000, currency: 'USD' });
});

test('an expense with someone who left stays in the history: no delete', async ({ page, context }) => {
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, true);
  shared.call('shared_create_group', { p_name: 'Viaje', p_type: 'viaje', p_currency: 'COP', p_display_name: 'Andrés' });
  const g = shared.groups[0]!;
  const me = g.members[0]!.id;
  g.members.push({ id: 'm-leo', user_id: 'user-leo', email: null, display_name: 'Leo', role: 'member', status: 'left' });
  const date = new Date().toISOString().slice(0, 10);
  // Leo left after paying his part: both expenses stay as the account's history.
  g.expenses.push({
    id: 'e-hotel', concept: 'Hotel', category_key: 'hogar', amount: 100_000, currency: 'COP', paid_by: me,
    split_mode: 'equal', date, created_at: new Date().toISOString(),
    splits: [{ member_id: me, amount: 50_000 }, { member_id: 'm-leo', amount: 50_000 }],
  });
  g.settlements.push({ id: 's-1', from: 'm-leo', to: me, amount: 50_000, currency: 'COP', method: 'cash', date, created_at: new Date().toISOString() });

  await page.goto(`compartidas/${g.id}`);
  await page.getByRole('button', { name: /Hotel/ }).click();
  await expect(page.getByTestId('shared-expense-kept')).toHaveText('Alguien de este gasto ya salió de la cuenta: se queda en el historial.');
  await expect(page.getByRole('button', { name: 'Eliminar gasto' })).toHaveCount(0);
});

test('phone: an expense from another day, and where to pay each other', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);
  shared.call('shared_create_group', { p_name: 'Casa', p_type: 'hogar', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Vale');
  shared.groups[0]!.members[1]!.pay_info = { bank: 'Bancolombia', account_type: 'savings', number: '123-456789-01' };
  shared.groups[0]!.members[1]!.pay_accounts = [
    { bank: 'Bancolombia', accountType: 'savings', number: '123-456789-01' },
    { bank: 'Wise', accountType: 'wise', number: 'vale@example.test' },
  ];

  // Vale paid yesterday's groceries: the date chip starts on Hoy.
  await page.goto('compartidas/g-1/gasto');
  await page.getByLabel('Valor').fill('80000');
  await page.getByLabel('Concepto').fill('Mercado');
  await page.getByTestId('split-summary').click();
  await page.getByRole('radiogroup', { name: '¿Quién pagó?' }).getByRole('button', { name: /Vale/ }).click();
  const chip = page.getByRole('button', { name: /^Elegir fecha/ });
  await expect(chip).toHaveText('Hoy');
  await chip.click();
  await page.getByRole('button', { name: 'Ayer', exact: true }).click();
  await expect(chip).toHaveText('Ayer');
  await page.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(page).toHaveURL(/\/compartidas\/g-1$/);
  const yesterday = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  expect(shared.groups[0]!.expenses[0]!.date).toBe(yesterday);

  // Settling up shows Vale's account with Copiar.
  await page.getByRole('tab', { name: 'Saldos' }).click();
  await page.getByTestId('shared-balance-row').getByRole('button', { name: /Saldar/ }).click();
  await expect(page.getByText('Transfiérele a Vale')).toBeVisible();
  // Both of them: the national one and the international one.
  const vale = page.getByTestId('pay-info');
  await expect(vale).toHaveCount(2);
  await expect(vale.first()).toContainText('Bancolombia · Ahorros');
  await expect(vale.first()).toContainText('123-456789-01');
  await expect(vale.first().getByRole('button', { name: 'Copiar' })).toBeVisible();
  await expect(vale.nth(1)).toContainText('Internacional · Wise');
  await expect(vale.nth(1)).toContainText('vale@example.test');

  // My own, from Miembros: a Bre-B key.
  await page.goto('compartidas/g-1?tab=miembros');
  await page.getByRole('button', { name: '+ Agregar tus datos de pago' }).click();
  const form = page.getByTestId('pay-info-form');
  await form.getByLabel('Banco').fill('Nequi');
  await form.getByRole('button', { name: 'Llave Bre-B' }).click();
  await form.getByLabel('Llave').fill('@andres');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Nequi · Llave Bre-B')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar', exact: true })).toBeVisible();

  // And an international one, with its SWIFT.
  await page.getByRole('button', { name: '+ Agregar otra cuenta' }).click();
  await expect(form.getByRole('button', { name: 'Internacional' })).toHaveAttribute('aria-pressed', 'true');
  await form.getByLabel('Banco').fill('Banco Ejemplo');
  await form.getByLabel('IBAN o número de cuenta').fill('DE00 0000 0000 0000');
  await form.getByLabel('SWIFT / BIC').fill('exmpde00');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Internacional · Banco Ejemplo')).toBeVisible();
  await expect(page.getByText('EXMPDE00')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(2);
});

test('phone: edit my own expense, then simplify debts and back', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);
  shared.call('shared_create_group', { p_name: 'Casa', p_type: 'hogar', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Vale');
  shared.join('ABCD2345', 'Leo');
  const g = shared.groups[0]!;
  const [me, vale, leo] = g.members.map((m) => m.id) as [string, string, string];
  const date = new Date().toISOString().slice(0, 10);
  const created_at = new Date().toISOString();
  // I wrote down the groceries; Vale wrote down a taxi she paid for Leo.
  g.expenses.push(
    {
      id: 'e-mercado', concept: 'Mercado', category_key: 'alimentacion', amount: 90_000, currency: 'COP', paid_by: me,
      split_mode: 'equal', date, created_at, mine: true,
      splits: [{ member_id: me, amount: 30_000 }, { member_id: vale, amount: 30_000 }, { member_id: leo, amount: 30_000 }],
    },
    {
      id: 'e-taxi', concept: 'Taxi', category_key: 'transporte', amount: 40_000, currency: 'COP', paid_by: vale,
      split_mode: 'exact', date, created_at, mine: false, created_by: 'user-Vale', splits: [{ member_id: leo, amount: 40_000 }],
    },
  );

  // Someone else's expense: no Editar, and only Vale deletes it (migration 0039).
  await page.goto(`compartidas/${g.id}`);
  await page.getByRole('button', { name: /Taxi/ }).click();
  await expect(page.getByRole('button', { name: 'Editar gasto' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Eliminar gasto' })).toHaveCount(0);
  await expect(page.getByTestId('shared-expense-not-mine')).toHaveText('Solo Vale puede eliminarlo.');

  // Mine: the same form, filled in.
  await page.getByRole('button', { name: /Mercado/ }).click();
  await page.getByRole('button', { name: 'Editar gasto' }).click();
  await expect(page).toHaveURL(new RegExp(`/compartidas/${g.id}/gasto/e-mercado$`));
  await expect(page.getByRole('dialog', { name: 'Editar gasto' })).toBeVisible();
  await expect(page.getByLabel('Valor')).toHaveValue('90.000');
  await expect(page.getByLabel('Concepto')).toHaveValue('Mercado');
  await page.getByLabel('Valor').fill('120000');
  await page.getByLabel('Concepto').fill('Mercado grande');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(new RegExp(`/compartidas/${g.id}$`));
  const edited = g.expenses.find((e) => e.id === 'e-mercado')!;
  expect(edited.concept).toBe('Mercado grande');
  expect(edited.amount).toBe(120_000);
  expect(edited.splits.map((x) => x.amount)).toEqual([40_000, 40_000, 40_000]);
  expect(g.expenses).toHaveLength(2);

  // Saldos, pair by pair: Vale and Leo each owe me 40.000 (and Leo owes Vale).
  await page.getByRole('tab', { name: 'Saldos' }).click();
  const rows = page.getByTestId('shared-balance-row');
  await expect(rows).toHaveCount(2);
  const toggle = page.getByRole('switch', { name: 'Simplificar deudas' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');

  // Simplified: Leo pays me everything, in one payment.
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(g.simplify_debts).toBe(true);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Leo');
  await expect(rows).toContainText(/Te debe \$\s?80\.000/);
  // Historial says why: the 40.000 Leo owed Vale passed on to me.
  await page.getByRole('tab', { name: 'Historial' }).click();
  await expect(page.getByTestId('shared-history-passed')).toContainText('Leo le debía a Vale y Vale te debía a ti');
  await page.getByRole('tab', { name: 'Saldos' }).click();

  // Off again before anyone pays: back to what each pair owes; the expenses never changed.
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(rows).toHaveCount(2);
  expect(g.expenses.map((e) => e.amount)).toEqual([120_000, 40_000]);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(rows).toHaveCount(1);

  await rows.getByRole('button', { name: /Saldar/ }).click();
  await page.getByRole('button', { name: 'Registrar pago' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Registrar pago' }).click();
  await expect.poll(() => g.settlements.length).toBe(1);
  expect(g.settlements[0]).toMatchObject({ from: leo, to: me, amount: 80_000 });

  // Leo paid me what he owed Vale: turning it off now would leave crossed debts (migration 0039).
  await page.getByRole('tab', { name: 'Saldos' }).click();
  await expect(page.getByTestId('shared-balance-row')).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Simplificar deudas' })).toBeDisabled();
  await expect(page.getByText('Ya hay pagos hechos con las deudas simplificadas: apagarlo dejaría deudas cruzadas que nadie podría saldar.')).toBeVisible();
  expect(g.simplify_debts).toBe(true);
});

test('phone: simplified in one currency, a debt in dollars covers one in pesos', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);
  shared.call('shared_create_group', { p_name: 'Muxi', p_type: 'otro', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Emma');
  shared.join('ABCD2345', 'Santi');
  const g = shared.groups[0]!;
  const [me, emma, santi] = g.members.map((m) => m.id) as [string, string, string];
  const date = new Date().toISOString().slice(0, 10);
  const created_at = new Date().toISOString();
  // I owe Emma 31.928 COP; Santi owes me 22,66 USD (and Emma 20 USD, Santi 31.928 COP to Emma).
  g.expenses.push(
    {
      id: 'e-cop', concept: 'Almuerzo', category_key: 'alimentacion', amount: 95_784, currency: 'COP', paid_by: emma,
      split_mode: 'equal', date, created_at, mine: false,
      splits: [{ member_id: me, amount: 31_928 }, { member_id: emma, amount: 31_928 }, { member_id: santi, amount: 31_928 }],
    },
    {
      id: 'e-usd', concept: 'Hosting', category_key: 'otros', amount: 2266, currency: 'USD', paid_by: me,
      split_mode: 'exact', date, created_at, mine: true, splits: [{ member_id: santi, amount: 2134 }, { member_id: emma, amount: 132 }],
    },
    {
      id: 'e-usd2', concept: 'Dominio', category_key: 'otros', amount: 2000, currency: 'USD', paid_by: emma,
      split_mode: 'exact', date, created_at, mine: false, splits: [{ member_id: santi, amount: 2000 }],
    },
  );
  g.simplify_debts = true;

  await page.goto(`compartidas/${g.id}`);
  await page.getByRole('tab', { name: 'Saldos' }).click();
  const one = page.getByRole('switch', { name: 'Todo en una moneda' });
  await expect(one).toHaveAttribute('aria-checked', 'false');
  await one.click();
  await expect(one).toHaveAttribute('aria-checked', 'true');
  expect(g.settle_currency).toBe('COP');
  await expect(page.getByTestId('shared-one-currency')).toContainText('1 USD = $ 4.000 COP');

  // One total for me, and two payments: Santi pays Emma (mine included) and passes me the rest.
  await expect(page.getByTestId('shared-hero')).toContainText(/\$\s?58\.712/);
  await expect(page.getByTestId('shared-hero')).not.toContainText('USD');
  const rows = page.getByTestId('shared-balance-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Santi → Emma' })).toContainText(/138\.576/);
  await expect(rows.filter({ hasText: /Te debe/ })).toContainText(/58\.712/);

  // Off before anyone pays: each currency apart again; then on once more.
  await one.click();
  await expect.poll(() => g.settle_currency).toBeNull();
  await page.getByRole('switch', { name: 'Todo en una moneda' }).click();
  await expect.poll(() => g.settle_currency).toBe('COP');

  await rows.filter({ hasText: /Te debe/ }).getByRole('button', { name: /Saldar/ }).click();
  await page.getByRole('button', { name: 'Registrar pago' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Registrar pago' }).click();
  await expect.poll(() => g.settlements.length).toBe(1);
  expect(g.settlements[0]).toMatchObject({ from: santi, to: me, amount: 58_712, currency: 'COP' });

  // Santi paid me in pesos what he owed in dollars: it stays in one currency (migration 0039).
  await page.getByRole('tab', { name: 'Saldos' }).click();
  await expect(page.getByRole('switch', { name: 'Todo en una moneda' })).toBeDisabled();
  await expect(page.getByTestId('shared-one-currency')).toContainText('Ya hay pagos en COP con todo en una moneda: no se puede cambiar ni apagar.');
  expect(g.settle_currency).toBe('COP');
});

test('phone: an income someone received, and an expense the account itself paid', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);
  shared.call('shared_create_group', { p_name: 'Casa', p_type: 'hogar', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Vale');
  const g = shared.groups[0]!;
  const vale = g.members[1]!.id;

  // The + sheet's Ingreso, with "¿Quién recibió?": Vale got it, she owes me my half.
  await page.goto('compartidas/g-1/gasto');
  await page.getByRole('dialog', { name: 'Nuevo gasto' }).getByRole('button', { name: 'Ingreso', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo ingreso' });
  await sheet.getByLabel('Valor').fill('60000');
  await sheet.getByLabel('Concepto').fill('Venta sofá');
  await expect(sheet.getByTestId('split-summary')).toHaveText('Recibiste tú · Partes iguales ▾');
  await sheet.getByTestId('split-summary').click();
  await sheet.getByRole('radiogroup', { name: '¿Quién recibió?' }).getByRole('button', { name: /Vale/ }).click();
  await expect(sheet.getByTestId('split-status')).toHaveText(/30\.000 por persona$/);
  await sheet.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(page).toHaveURL(/\/compartidas\/g-1$/);
  expect(g.expenses[0]).toMatchObject({ kind: 'income', paid_by: vale, amount: 60_000 });
  await expect(page.getByTestId('shared-hero')).toContainText('30.000');
  await expect(page.getByTestId('shared-expenses')).toContainText('Recibió Vale');

  // "Cuenta compartida" paid the repair: no split, nobody's finances.
  await page.goto('compartidas/g-1/gasto');
  await page.getByLabel('Valor').fill('50000');
  await page.getByLabel('Concepto').fill('Arreglo');
  await page.getByTestId('split-summary').click();
  await page.getByRole('radiogroup', { name: '¿Quién pagó?' }).getByRole('button', { name: /Cuenta compartida/ }).click();
  await expect(page.getByTestId('split-summary')).toHaveText('Pagó la cuenta compartida ▴');
  await expect(page.getByTestId('split-status')).toHaveCount(0);
  await expect(page.getByTestId('shared-effect')).toContainText('no entra a las finanzas de nadie');
  await page.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(page).toHaveURL(/\/compartidas\/g-1$/);
  expect(g.expenses[1]).toMatchObject({ kind: 'expense', paid_by: null, splits: [] });
  await expect(page.getByTestId('shared-expenses')).toContainText('De la cuenta');
  await expect(page.getByTestId('shared-fund')).toContainText('50.000');
  await expect(page.getByTestId('shared-hero')).toContainText('30.000');
});

test('phone: a repeating expense changed only this time, then from now on; leaving drops what was still to come', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);
  shared.call('shared_create_group', { p_name: 'Casa', p_type: 'hogar', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Vale');
  const g = shared.groups[0]!;
  const [me, vale] = g.members.map((m) => m.id) as [string, string];
  const date = new Date().toISOString().slice(0, 10);
  const created_at = new Date().toISOString();
  const splits = [{ member_id: me, amount: 45_000 }, { member_id: vale, amount: 45_000 }];
  g.recurring.push({
    id: 'r-arriendo', concept: 'Arriendo', frequency: 'monthly', start_date: date, next_date: '2099-01-01',
    amount: 90_000, currency: 'COP', paid_by: me, split_mode: 'equal', kind: 'expense', category_key: 'hogar', category_name: null,
    splits, mine: true,
  });
  g.expenses.push({
    id: 'e-arriendo', concept: 'Arriendo', category_key: 'hogar', amount: 90_000, currency: 'COP', paid_by: me,
    split_mode: 'equal', date, created_at, mine: true, created_by: USER_ID, recurring_id: 'r-arriendo', splits,
  });
  // An earlier time, renamed only then: with more than one written, editing asks.
  g.expenses.push({
    id: 'e-renta', concept: 'Renta', category_key: 'hogar', amount: 90_000, currency: 'COP', paid_by: me,
    split_mode: 'equal', date: '2020-01-01', created_at, mine: true, created_by: USER_ID, recurring_id: 'r-arriendo', splits,
  });

  const edit = async (value: string, answer: 'Solo esta' | 'Esta y las siguientes') => {
    await page.goto(`compartidas/${g.id}`);
    await page.getByRole('button', { name: /Arriendo/ }).click();
    await page.getByRole('button', { name: 'Editar gasto' }).click();
    await page.getByLabel('Valor').fill(value);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const ask = page.getByRole('alertdialog', { name: '¿Cambiar también las próximas veces?' });
    await ask.getByRole('button', { name: answer }).click();
    await expect(page).toHaveURL(new RegExp(`/compartidas/${g.id}$`));
  };

  // Only this time: the rule stays as it was.
  await edit('100000', 'Solo esta');
  await expect.poll(() => g.expenses[0]!.amount).toBe(100_000);
  expect(g.recurring[0]!.amount).toBe(90_000);
  expect(shared.calls).not.toContain('shared_edit_recurring');

  // From now on: the rule changes too, and the coming months show the new amount.
  await edit('120000', 'Esta y las siguientes');
  await expect.poll(() => g.recurring[0]!.amount).toBe(120_000);
  expect(g.recurring[0]!.splits!.map((x) => x.amount)).toEqual([60_000, 60_000]);
  const coming = () => page.evaluate(async () => {
    const open = indexedDB.open('myfinance_v1');
    const dbh: IDBDatabase = await new Promise((ok, ko) => { open.onsuccess = () => ok(open.result); open.onerror = () => ko(open.error); });
    const req = dbh.transaction('transactions').objectStore('transactions').getAll();
    const all: Array<{ id: string; amount: number }> = await new Promise((ok) => { req.onsuccess = () => ok(req.result); });
    return all.filter((t) => t.id.startsWith('shared:rec:') || t.id.startsWith('shared-month:')).map((t) => `${t.id.split(':')[0]}:${t.amount}`);
  });
  await expect.poll(async () => (await coming()).filter((x) => x.startsWith('shared:')).every((x) => x === 'shared:120000')).toBe(true);
  expect((await coming()).length).toBeGreaterThan(0);

  // Vale pays her part (this time and the earlier one); I leave: what was still to come goes, what happened stays.
  g.settlements.push({ id: 's-1', from: vale, to: me, amount: 105_000, currency: 'COP', method: 'cash', date, created_at });
  await page.goto(`compartidas/${g.id}`);
  await page.getByRole('tab', { name: 'Miembros' }).click();
  await page.getByRole('button', { name: 'Salir de la cuenta' }).click();
  const sure = page.getByRole('alertdialog', { name: '¿Salir de Casa?' });
  await expect(sure).toContainText('Lo que se repite y pagas tú deja de anotarse');
  await sure.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByText('Saliste de Casa')).toBeVisible();
  await expect.poll(coming).toEqual([]);
});

test('phone: fixing the name of a repeat just created fixes the next ones too, without asking', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);
  shared.call('shared_create_group', { p_name: 'Org', p_type: 'otro', p_currency: 'USD', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Vale');
  const g = shared.groups[0]!;
  const [me, vale] = g.members.map((m) => m.id) as [string, string];
  const date = new Date().toISOString().slice(0, 10);
  const splits = [{ member_id: me, amount: 1_500 }, { member_id: vale, amount: 1_500 }];
  g.recurring.push({
    id: 'r-gh', concept: 'Gasto', frequency: 'monthly', start_date: date, next_date: '2099-01-01',
    amount: 3_000, currency: 'USD', paid_by: me, split_mode: 'equal', kind: 'expense', category_key: 'otros', category_name: null,
    splits, mine: true,
  });
  g.expenses.push({
    id: 'e-gh', concept: 'Gasto', category_key: 'otros', amount: 3_000, currency: 'USD', paid_by: me,
    split_mode: 'equal', date, created_at: new Date().toISOString(), mine: true, created_by: USER_ID, recurring_id: 'r-gh', splits,
  });

  await page.goto(`compartidas/${g.id}`);
  await page.getByRole('button', { name: /Gasto/ }).click();
  await page.getByRole('button', { name: 'Editar gasto' }).click();
  await page.getByLabel('Concepto').fill('GitHub');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(new RegExp(`/compartidas/${g.id}$`));
  await expect.poll(() => g.recurring[0]!.concept).toBe('GitHub');
  expect(g.expenses[0]!.concept).toBe('GitHub');
});

test('phone: the account settles on the 10th, and what I owe it falls on that day', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);
  shared.call('shared_create_group', { p_name: 'Org', p_type: 'otro', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Vale');
  const g = shared.groups[0]!;
  const [me, vale] = g.members.map((m) => m.id) as [string, string];
  const date = new Date().toISOString().slice(0, 10);
  g.expenses.push({
    id: 'e-vale', concept: 'Hosting', category_key: 'servicios', amount: 60_000, currency: 'COP', paid_by: vale,
    split_mode: 'equal', date, created_at: new Date().toISOString(), mine: false, created_by: 'other', recurring_id: null,
    splits: [{ member_id: me, amount: 30_000 }, { member_id: vale, amount: 30_000 }],
  });

  await page.goto(`compartidas/${g.id}`);
  await page.getByRole('tab', { name: 'Saldos' }).click();
  const day = page.getByTestId('shared-settle-day');
  await expect(day).toContainText('Lo que debes o te deben cae en tus finanzas en tu próximo día de pago');
  await day.getByRole('combobox').selectOption('10');
  await expect(page.getByText('Ahora se saldan el día 10')).toBeVisible();
  expect(g.settle_day).toBe(10);
  await expect(day).toContainText('cae el día 10 en tus finanzas');

  // My month's row with the account falls on a 10th, on or after the expense.
  const owe = () => page.evaluate(async () => {
    const open = indexedDB.open('myfinance_v1');
    const dbh: IDBDatabase = await new Promise((ok, ko) => { open.onsuccess = () => ok(open.result); open.onerror = () => ko(open.error); });
    const req = dbh.transaction('transactions').objectStore('transactions').getAll();
    const all: Array<{ id: string; date: string; amount: number }> = await new Promise((ok) => { req.onsuccess = () => ok(req.result); });
    return all.filter((t) => t.id.startsWith('shared-month:')).map((t) => `${t.date.slice(8)}:${t.amount}`);
  });
  await page.goto(`compartidas/${g.id}`);
  await expect.poll(owe).toEqual(['10:30000']);
});

test('desktop, Spanish: change the link, take someone out and invite them again (audit SEC-1)', async ({ page, context }) => {
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page, true);
  shared.call('shared_create_group', { p_name: 'Casa', p_type: 'hogar', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Sofía');
  shared.join('ABCD2345', 'Mateo');
  const g = shared.groups[0]!;
  // Mateo owes me 30.000.
  const [me, , mateo] = g.members;
  g.expenses.push({
    id: 'e-1', concept: 'Mercado', category_key: 'mercado', amount: 60_000, currency: 'COP', paid_by: me!.id, split_mode: 'exact',
    date: new Date().toISOString().slice(0, 10), created_at: new Date().toISOString(), kind: 'expense', category_name: null,
    original_currency: null, original_amount: null, fx_rate: null, recurring_id: null, mine: true, created_by: USER_ID,
    splits: [{ member_id: me!.id, amount: 30_000, pct: null }, { member_id: mateo!.id, amount: 30_000, pct: null }],
  });
  await page.goto('compartidas');
  await expect(page.getByRole('heading', { name: 'Casa' })).toBeVisible();

  // Cambiar enlace: asked first, then the new one is copied.
  await page.getByRole('button', { name: 'Cambiar enlace' }).click();
  await page.getByRole('alertdialog', { name: '¿Cambiar el enlace de invitación?' }).getByRole('button', { name: 'Cambiar enlace' }).click();
  await expect(page.getByText('Enlace nuevo copiado. El anterior ya no sirve.')).toBeVisible();
  expect(g.invite_code).toBe('NEWC0DE9');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('/u/NEWC0DE9');

  // Mateo owes: he can't be taken out yet (same rule as leaving).
  const mateoRow = page.getByText('Mateo', { exact: true }).locator('xpath=ancestor::div[2]');
  await mateoRow.getByRole('button', { name: 'Sacar' }).click();
  await expect(page.getByText('Mateo tiene saldo pendiente: primero hay que saldar.')).toBeVisible();
  expect(shared.calls).not.toContain('shared_remove_member');

  // Sofía is settled: out she goes, after ¿Seguro?.
  const sofiaRow = page.getByText('Sofía', { exact: true }).locator('xpath=ancestor::div[2]');
  await sofiaRow.getByRole('button', { name: 'Sacar' }).click();
  await page.getByRole('alertdialog', { name: '¿Sacar a Sofía?' }).getByRole('button', { name: 'Sacar de la cuenta' }).click();
  await expect(page.getByText('Sofía ya no está en la cuenta')).toBeVisible();
  expect(g.members[1]!.status).toBe('left');

  // She only comes back invited.
  await page.getByText('Sofía', { exact: true }).locator('xpath=ancestor::div[2]').getByRole('button', { name: 'Invitar de nuevo' }).click();
  await expect(page.getByText('Invitaste de nuevo a Sofía')).toBeVisible();
  expect(g.members[1]!.status).toBe('pending');
});

test('a link that no longer lets me in says so (audit SEC-1)', async ({ page, context }) => {
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  shared.groups.push({
    id: 'g-x', name: 'Roomies', type: 'hogar', currency: 'COP', invite_code: 'ROOM2345', created_at: new Date().toISOString(),
    expenses: [], settlements: [], recurring: [],
    members: [
      { id: 'm-a', user_id: 'user-ana', email: null, display_name: 'Ana', role: 'admin', status: 'active' },
      { id: 'm-me', user_id: USER_ID, email: null, display_name: 'Andrés', role: 'member', status: 'left' },
    ],
  });
  await signIn(page, true);
  await page.goto('u/ROOM2345');
  await page.getByRole('button', { name: /Unirme/ }).click();
  await expect(page.getByText('Ya no estás en esta cuenta. Pide que te inviten de nuevo.')).toBeVisible();
});

test('phone: deleting the account is allowed with a shared balance, and says what stays (audit LEG-1)', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  shared.call('shared_create_group', { p_name: 'Casa', p_type: 'hogar', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Sofía');
  const g = shared.groups[0]!;
  g.expenses.push({
    id: 'e-1', concept: 'Mercado', category_key: 'mercado', amount: 60_000, currency: 'COP', paid_by: g.members[1]!.id, split_mode: 'exact',
    date: new Date().toISOString().slice(0, 10), created_at: new Date().toISOString(), kind: 'expense', category_name: null,
    original_currency: null, original_amount: null, fx_rate: null, recurring_id: null, mine: false, created_by: 'user-Sofía',
    splits: [{ member_id: g.members[0]!.id, amount: 30_000, pct: null }, { member_id: g.members[1]!.id, amount: 30_000, pct: null }],
  });
  await signIn(page, false);
  await page.goto('ajustes/cuenta/eliminar');
  await expect(page.getByTestId('delete-unsettled')).toContainText('Puedes eliminar tu cuenta igual');
  await expect(page.getByTestId('delete-unsettled').getByRole('link', { name: 'Saldar antes en Casa ›' })).toBeVisible();
  const remove = page.getByRole('button', { name: 'Eliminar mi cuenta' });
  await page.getByLabel('Escribe tu contraseña para confirmar').fill('clave-actual-123');
  await expect(remove).toBeEnabled();
});

test('phone: freezing an account pauses it for everyone; what was owed before stays (Root, 2026-12-11)', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shared = new FakeShared();
  await fakeBackend(context, shared);
  await signIn(page, false);
  shared.call('shared_create_group', { p_name: 'Hogar', p_type: 'hogar', p_currency: 'COP', p_display_name: 'Andrés' });
  shared.join('ABCD2345', 'Vale');
  const g = shared.groups[0]!;
  const [me, vale] = g.members.map((m) => m.id) as [string, string];
  const iso = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const add = (id: string, concept: string, date: string) => g.expenses.push({
    id, concept, category_key: 'hogar', amount: 60_000, currency: 'COP', paid_by: vale,
    split_mode: 'equal', date, created_at: new Date().toISOString(), mine: false, created_by: 'other', recurring_id: null,
    splits: [{ member_id: me, amount: 30_000 }, { member_id: vale, amount: 30_000 }],
  });
  add('e-today', 'Mercado', iso(0));
  add('e-later', 'Internet', iso(5));
  // What I owe the account, added up over its month rows.
  const owe = () => page.evaluate(async () => {
    const open = indexedDB.open('myfinance_v1');
    const dbh: IDBDatabase = await new Promise((ok, ko) => { open.onsuccess = () => ok(open.result); open.onerror = () => ko(open.error); });
    const req = dbh.transaction('transactions').objectStore('transactions').getAll();
    const all: Array<{ id: string; amount: number; deletedAt?: string | null }> = await new Promise((ok) => { req.onsuccess = () => ok(req.result); });
    return all.filter((t) => t.id.startsWith('shared-month:') && !t.deletedAt).reduce((s, t) => s + t.amount, 0);
  });
  await page.goto(`compartidas/${g.id}`);
  await expect.poll(owe).toBe(60_000);

  // Freeze, behind a "¿Seguro?".
  await page.getByRole('tab', { name: 'Miembros' }).click();
  await page.getByTestId('shared-freeze').click();
  const sure = page.getByRole('alertdialog', { name: '¿Congelar Hogar?' });
  await expect(sure).toContainText('Lo que se debía antes se sigue viendo y se salda normal');
  await sure.getByRole('button', { name: 'Congelar cuenta' }).click();
  await expect(page.getByText('Congelaste Hogar')).toBeVisible();
  await expect(page.getByTestId('shared-frozen')).toContainText('Congelada desde');
  expect(shared.calls).toContain('shared_freeze');

  // Today's still counts; the one in 5 days falls on a frozen day and doesn't.
  await expect.poll(owe).toBe(30_000);
  await page.getByRole('tab', { name: 'Gastos' }).click();
  await expect(page.getByRole('button', { name: 'Agregar gasto' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Historial' }).click();
  await expect(page.getByTestId('shared-history-freezes')).toContainText('Tú la congelaste');
  await expect(page.getByTestId('shared-history-freezes')).toContainText('Internet');

  // Thawed the same day: nothing was frozen, everything counts again.
  await page.getByRole('tab', { name: 'Gastos' }).click();
  await page.getByTestId('shared-freeze').click();
  await page.getByRole('alertdialog', { name: '¿Descongelar Hogar?' }).getByRole('button', { name: 'Descongelar cuenta' }).click();
  await expect(page.getByText('Descongelaste Hogar')).toBeVisible();
  await expect(page.getByTestId('shared-frozen')).toHaveCount(0);
  await expect.poll(owe).toBe(60_000);
});
