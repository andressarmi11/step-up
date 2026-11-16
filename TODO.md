# TODO

Open work is planned per audit (the latest: 2026-11-15, tasks T-01 to T-18)
and tracked in the project, not here. The version and every change are in
`package.json` and `CHANGELOG.md`.

## Technical notes for whoever picks this project up
- Start from `graphify-out/GRAPH_REPORT.md` (CLAUDE.md).
- Before adding up or grouping transactions by period, run them through
  `withResolvedPeriods()` (`domain/period/resolve.ts`).
- Any new calculation goes in `domain/`, with its tests next to it — see
  CONTRIBUTING.md.
- `node_modules` has to live on a local disk, not on a network mount.
