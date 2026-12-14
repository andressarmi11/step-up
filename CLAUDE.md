# Step Up — notes for Claude

## Versioning (always)

- Semantic Versioning in `package.json` (`npm version X.Y.Z --no-git-tag-version`,
  which also updates `package-lock.json`). The app shows it in Ajustes and the
  legal pages (`VITE_APP_VERSION`, from vite.config.ts).
  - PATCH (1.4.0 → 1.4.1): fixes only.
  - MINOR (1.4.x → 1.5.0): new features, backwards compatible. Before a
    MINOR reaches `main`, run Phone (WebKit) once (Actions › Phone › Run
    workflow) and keep it green.
  - MAJOR (→ 2.0.0): breaks existing data, sync or flows.
- Every PR that changes the app bumps the version and adds its entry to
  `CHANGELOG.md` under the new version with the date: `## [1.4.1] — YYYY-MM-DD`.
  Test-only or docs-only PRs don't bump.

## Every change

- Its own branch and PR to `main`; merge when CI is green.
- `npm run check && npm run test:e2e` (or the touched specs) green before each push.
  `check` = typecheck (app + e2e), lint, unit tests and an up-to-date `pushText.gen.js`.
- New text goes in `src/i18n/texts.es.ts` and `src/i18n/texts.en.ts` (English loads on demand; `texts.ts` joins both).
- Update the e2e when behaviour changes; never delete tests.
- A PR that touches shared-account SQL (`supabase/migrations/*shared*`,
  `shared_*` functions, `delete_account`) needs `supabase/tests/` green
  locally first (`npx supabase test db`, or `scripts/pgtap/run.sh` without
  Docker; see docs/TESTING.md).
- SQL that Root pastes by hand (`drop`, `delete`, `alter … constraint`): a dump
  first (docs/OPERACION.md §1, `pg_dump` works without Docker) noted in §1's
  table, then `migration repair` and the row in §9.
- If the diff touches `supabase/functions/ingest/pushText.gen.js` for any
  reason (also `formatMoney` or anything it imports), redeploy `ingest` AND
  `send-reminders` (audit 2026-12-14 OPS-1: 1.46.0 changed it through
  `formatMoney` and `ingest` stayed behind).
- If `src/features/inbox/pushText.ts` or the `inbox.push*` texts change,
  regenerate `supabase/functions/ingest/pushText.gen.js`
  (`node scripts/build-push-text.mjs`) and both Edge Functions that import it,
  `ingest` and `send-reminders`, have to be redeployed (`npm run check` fails
  if the file is stale).

## How to work (every request)

- Read `graphify-out/` first (`GRAPH_REPORT.md`, `graphify query`) instead of
  scanning the code, to save tokens; refresh it with `graphify update .` in
  every PR.
- Use the matching skill (below) or agent when one fits; if none helps, just
  do the work directly.

## Skills

- Always consider the project skills in `.agents/skills/` (linked from
  `.claude/skills/`); `docs/SKILLS.md` says what each is for. Start with
  `using-agent-skills`.

## Consejo de sabios and agents

- Step Up has its own council in `docs/consejo/` (31 experts, `_CONTEXT.md`,
  `_RULES.md`) and its own `friday-*` agents in `.claude/agents/`, which
  override the global ones here. They never read or write any other vault or
  project; audits go to `docs/consejo/audits/<date>/`.

## Plugins

- `.claude/settings.json` enables `ponytail` (shortest working solution) and
  `frontend-design` for every session, cloud included. `ecc` and
  `superpowers` stay off here on purpose: their skill lists and hooks cost
  more context than they save.

## Knowledge graph (graphify)

- `graphify-out/` holds the code graph (`graph.json`, `graph.html`,
  `GRAPH_REPORT.md`). Query it with `graphify query "..."`,
  `graphify explain "X"` or `graphify path "A" "B"`.
- Regenerate it after each code change, in the same PR (AST only, no LLM or
  API key, works on Linux/cloud):
  `pip install "graphifyy[sql]"` (once), then `graphify update .`
  (add `--force` after a refactor that deletes code).
- On a merge conflict in `graphify-out/`, take either side and run
  `graphify update .` again.
