# Step up

A personal finance app built around pay periods (quincenas — the two
paydays most Colombian salaries run on, the 1st–15th and the 16th–end
of month) and Colombian pesos. It answers three questions in three
seconds: how much do I have left in the pay period starting on the
10th, how much in the one starting on the 25th, and how much for the
month.

You sign in with an account (email); your data lives on the phone
(IndexedDB) and syncs to Supabase, so it is on every device and survives
losing one. Installable as a web app on iPhone and as an Android APK.
Live at https://stepup-finance.com.

## Getting started

```bash
git clone https://github.com/andressarmi11/step-up.git
cd step-up
npm install
npm run dev
```

Open `http://localhost:5173/step-up/`. Without `VITE_SUPABASE_*` in
`.env.local` the dev server runs fully local (no sign-in), which is how
the e2e suite runs it.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run preview` | Serves the production build locally |
| `npm run check` | Typecheck (app + e2e), lint, unit tests and `pushText.gen.js` up to date: run before each push |
| `npm run test` | ~1.200 unit tests in ~120 files (Vitest) |
| `npm run test:e2e` | ~300 end-to-end tests in 87 specs (Playwright, Chromium); the phone specs in WebKit run by hand (`docs/TESTING.md`) |
| `npm run preview:iphone` | Opens the app on a simulated iPhone (WebKit); starts the dev server only. `-- --shots` leaves screenshots in `preview-shots/` |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no emit (includes `typecheck:e2e` separately for `e2e/`) |

## Documentation

| File | What it's for |
|---|---|
| [docs/USER_MANUAL.md](docs/USER_MANUAL.md) | How to use each screen |
| [docs/CUENTA.md](docs/CUENTA.md) | Account, cross-device sync, and Supabase setup |
| [docs/ATAJOS_IOS.md](docs/ATAJOS_IOS.md) | Dictating expenses, and automating from bank SMS with Shortcuts |
| [docs/APP_NATIVA.md](docs/APP_NATIVA.md) | Android/iOS app (Capacitor): test APK, and what's left for Google Play and the App Store |
| [DEPLOYMENT.md](DEPLOYMENT.md) | From this code to stepup-finance.com (Cloudflare), the iPhone and Android |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it's put together internally |
| [docs/FINANCIAL_LOGIC.md](docs/FINANCIAL_LOGIC.md) | How every number is calculated |
| [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md) | How push reminders work |
| [docs/TESTING.md](docs/TESTING.md) | What's tested and how to run it |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Code style guide |
| [CHANGELOG.md](CHANGELOG.md) | Change history by phase |
| [docs/CONTEXT.md](docs/CONTEXT.md) | Memory of decisions across development sessions |

## Stack

React 18 + strict TypeScript + Vite · Dexie (IndexedDB) · Supabase
(Postgres + Auth + Edge Functions, Free plan) · Cloudflare Workers
(+ Workers AI) · Capacitor (Android/iOS) · Vitest + Playwright ·
vite-plugin-pwa. Charts are hand-drawn SVG (no chart library).

## Status

In use, released continuously: the version is in `package.json` and each
change is in `CHANGELOG.md`. Open work lives in the audit plans of the
project, not in `TODO.md`.
