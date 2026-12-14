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

## SQL tests (pgTAP)

`supabase/tests/shared.test.sql` tests the real SQL of shared accounts
and account deletion (create, 40/30/30 expense, settle, leave with and
without balance, change the link, remove a member, invite again,
`delete_account` with a balance, `materialize` with a future date,
permissions and the quota locks). The JS copy in e2e 56 (`FakeShared`)
doesn't run any of it.

- With Docker: `npx supabase start && npx supabase test db`.
- Without Docker (Linux or the cloud container, Postgres 16 + pgTAP):
  `sudo apt-get install -y postgresql-<major>-pgtap`, start Postgres, then
  `PGUSER=postgres scripts/pgtap/run.sh`. It creates a throwaway database,
  applies `scripts/pgtap/stub.sql` (the bits of Supabase the migrations
  need: `auth.users`, `auth.uid()`, roles, cron) and every migration, and
  runs the tests.

Not in CI, to save minutes. **A PR that touches
`supabase/migrations/*shared*` or the shared/account-deletion functions
isn't merged without these green locally.**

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
