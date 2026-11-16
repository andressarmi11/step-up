# Deployment — from the code to stepup-finance.com and the phone

How Step up goes from this repository to https://stepup-finance.com, the
iPhone home screen and the Android APK. Day-to-day releases are just "merge
to `main`"; the rest is setup you do once.

## 0. What you need

- Access to the **private** GitHub repository `andressarmi11/step-up`.
  Keep it private: it holds `android/` signing material for local builds
  (audit 2026-11-15, NAT-3). Nothing here needs it public.
- [Node.js](https://nodejs.org) 22 (CI uses 22; 20 still builds) and Git.
- A [Supabase](https://supabase.com) project (Free plan) and a
  [Cloudflare](https://dash.cloudflare.com) account (free plan).

---

## 1. Run the project on your computer

```bash
git clone https://github.com/andressarmi11/step-up.git
cd step-up
npm install
npm run dev
```

Open `http://localhost:5173/step-up/`. Before each push:

```bash
npm run check        # typecheck (app + e2e), lint, unit tests, pushText.gen.js up to date
npm run test:e2e     # or only the specs you touched
```

Locally the app lives under `/step-up/`; on Cloudflare it is built with
base `/` (`vite.config.ts` reads `WORKERS_CI`).

---

## 2. Cloudflare Workers Builds (the web app)

The site is the Worker **step-up** (config in `wrangler.jsonc`): the built
app in `dist/` as static assets, unknown routes answer with `index.html`
(the router resolves them), and `worker/index.ts` answers `/api/*`
(Step up AI on Workers AI free, `/api/transcribe`).

Set up once in the Cloudflare dashboard:

1. Workers & Pages → **Create** → **Import a repository** → pick
   `andressarmi11/step-up` (Cloudflare's GitHub app reads private repos).
2. Build command `npm run build`, production branch `main`. PR branches
   get preview builds (`npx wrangler preview`, which needs the `previews`
   block of `wrangler.jsonc`).
3. Build variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
   `VITE_VAPID_PUBLIC_KEY`, `VITE_TURNSTILE_SITE_KEY` (see section 3).
4. Custom domain: Settings → Domains & Routes → `stepup-finance.com`.

Every merge to `main` deploys on its own. A merge commit with `[skip ci]`
also skips the Cloudflare build. GitHub Actions only runs CI on pull
requests (`.github/workflows/ci.yml`); the APK and the WebKit phone specs
are manual workflows.

---

## 3. Supabase — account, sync and notifications

The app needs an account (Root, D9 of the 2026-11-15 audit): sign-in,
sync between devices, Buzón, shared accounts and push all live here. The
production project is on the **Free** plan; nothing here needs a paid one.

### 3.1 Create the project

1. Go to [supabase.com](https://supabase.com) → **New project**.
2. Choose a database password (save it; you'll only need it if you
   connect via `psql`, not for day-to-day use).
3. Wait 1-2 minutes for the project to finish being created.

### 3.2 Apply the schema

In the Supabase panel → **SQL Editor** → **New query**, paste and run,
**in this order**, the contents of:

1. `supabase/migrations/0001_init.sql`
2. `supabase/migrations/0002_push_subscriptions.sql`

(The third one, `0003_reminder_cron.sql`, is applied later, in step
4.5 — it needs data you don't have yet.)

Then every other file in `supabase/migrations/`, in numeric order (0004
onward). They're re-runnable.

> **Upgrading an existing project:** apply the new migrations **before**
> deploying the app version that needs them — the app always sends their
> columns, and Postgres rejects a row with a column it doesn't have. The
> redesign (v4) needs `0013_currency_cash.sql` (per-transaction currency,
> quick currencies), `0014_transaction_reminder.sql` (per-transaction
> reminder and time) and `0015_reminder_v2.sql` (the general reminder,
> `settings.reminder`; it also moves an existing reminder cron from every
> 15 to every **10 minutes**, reusing the job's own command, so no URL or
> secret is needed).

### 3.3 Enable email login

Panel → **Authentication** → **Providers** → confirm that **Email** is
enabled, with "Confirm email" and "Magic Link" turned on (this is the
default). You don't need to configure any third-party OAuth — the app
only uses magic link by email.

### 3.4 Connect the app to your project

Panel → **Project Settings** → **API**. Copy:

- **Project URL**
- **anon public** key (the `anon` one, **never** the `service_role` one)

Create a `.env.local` file at the project root (never commit it to
git — it's already in `.gitignore`):

```bash
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-anon-key-aqui
```

For the **deployed** site, the same values are build variables of the
Worker in Cloudflare (Workers & Pages → step-up → Settings → Build →
Variables), not GitHub secrets.

Run `npm run dev` again — now the app will ask you to sign in with
your email before showing any screen. This is intentional. The `anon key` ships
inside the app anyway (anyone can read it from the bundle); with Row Level
Security on every table, that key alone gives no access to anyone's data.

### 3.5 Push notifications (needed for reminders and Buzón alerts)

See **[docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md)** — it has its
own complete guide (generating VAPID keys, deploying the Edge
Function, scheduling the cron — every 10 minutes since reminders v2, so
"30 minutes before" arrives on time). It's the most advanced part of the
whole project; skip it if for now you only want cloud backup.

---

## 4. Install on the iPhone

1. Open https://stepup-finance.com in **Safari** (Chrome on iOS can't
   install web apps).
2. Share → **Add to Home Screen** → **Add**.

Notifications only work when the app is opened from that icon (Apple's
rule). After a deploy, close and reopen the app to pick up the new version.

---

## 5. Android

The APK is built **by hand** (Actions → Android → Run workflow, or locally
following `docs/APP_NATIVA.md`). It is never built on pull requests or on
`main`. Signing and distribution: `docs/APP_NATIVA.md`.

---

## 6. Releasing a change

1. Branch, change, bump the version (`npm version X.Y.Z --no-git-tag-version`)
   and add the `CHANGELOG.md` entry (CLAUDE.md).
2. Open a PR to `main`; CI runs on it.
3. Merge. Cloudflare deploys `main`.
4. If the PR touched `supabase/functions/ingest` or `pushText.gen.js`, redeploy
   the Edge Function: `npx supabase functions deploy ingest`.
5. SQL: additive migrations go through the Supabase connector; anything with
   `drop`/`delete`/`alter … constraint` is pasted in the SQL Editor, then
   `npx supabase migration repair --status applied <versions>` (OPERACION.md).

---

## Common troubleshooting

| Problem | Likely cause |
|---|---|
| Blank page locally but fine on the site | Open `/step-up/` locally; the site uses base `/` |
| The iPhone shows the old version | Close the app fully and reopen it (the service worker swaps on the next start) |
| "Add to Home Screen" doesn't show up on iOS | You have to be in Safari, not Chrome or an in-app browser |
| Notifications don't arrive | `docs/NOTIFICATIONS.md`: VAPID keys, Edge Function and cron are manual steps |
| `npm install` fails | Node 22 (`node -v`); delete `node_modules` and run `npm ci` |
| A card purchase moved its payment date after editing the card | Shouldn't happen: each purchase stores its own `cyclePaymentDate`. It's a bug |
