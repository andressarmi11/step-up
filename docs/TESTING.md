# Testing

Before each push: `npm run check` (typecheck of `src/` and `e2e/`, lint,
unit tests, and a check that `supabase/functions/ingest/pushText.gen.js`
matches the source), then the e2e specs you touched.

## Unit tests (Vitest)

```bash
npm run test        # everything once (~1.200 tests in ~120 files)
npm run test:watch  # interactive
```

Files: `src/**/*.test.{ts,tsx}`, plus the Edge Functions' pure helpers
(`supabase/functions/**/*.test.ts`, for example `send-reminders/policy.test.ts`)
and the Worker (`worker/**/*.test.ts`). Pure functions over `src/domain/`
(card cycles, pay periods, recurrence, the cuadre, shared accounts, the
SMS and dictation parsers), the inbox push text, the Supabase mappers and
static guards (deletes are atomic, the type scale, no "ad" class names).

## E2E tests (Playwright)

```bash
npm run test:e2e                                   # all projects
npx playwright test e2e/60-new-movement.spec.ts    # one spec
```

About 300 tests in 87 specs, in these projects (`playwright.config.ts`):

- `chromium`: the app on a production build (`npm run build && npm run
  preview`), fully local, no account.
- `isolation`: specs that import source modules, against the dev server.
- `cloud-sync`: a production build pointed at a fake Supabase host the
  specs answer themselves (`e2e/cloudFake.ts`): sign-in, sync, Buzón,
  shared accounts. Nothing leaves the machine.
- `landing`: the desktop landing.
- `mobile-safari` (iPhone 13, WebKit): **not** on PRs. The Phone workflow
  (Actions › Phone › Run workflow) runs the main phone specs before each
  MINOR release (decision D8, audit 2026-11-15). Locally:
  `npx playwright test --project=mobile-safari e2e/60-new-movement.spec.ts`.

## What's not covered (on purpose)

- The Edge Functions run in Deno; only their pure helpers are unit-tested.
  `ingest` reuses the app's parser through the `pushText.gen.js` bundle,
  which `npm run check` and CI verify.
- No tests against the real Supabase. The shared-accounts SQL gets pgTAP
  tests run locally (audit 2026-11-15, T-04).

## CI

`.github/workflows/ci.yml` runs only on pull requests (not on pushes to
`main`, and not for docs or `graphify-out/` alone): no conflict markers,
typecheck (app + e2e), lint, unit tests, the `pushText.gen.js` check, and
the e2e projects `chromium`, `isolation`, `cloud-sync` and `landing`. The
Playwright browser is cached between runs. The APK and the WebKit phone
specs are manual workflows.
