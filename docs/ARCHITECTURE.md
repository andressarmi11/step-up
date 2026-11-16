# Architecture

## Layers

```
UI (React, componentes .tsx)
   ↓ hooks (useLiveQuery de Dexie, hooks propios)
domain/ (pure TypeScript — no React, no Dexie, no Supabase)
   ↓
Repository (interfaz, src/data/repository.ts)
   ├─ LocalRepository   (Dexie / IndexedDB) — fuente de verdad offline
   └─ SupabaseRepository (Postgres, via RLS) — cloud backup/sync
```

`domain/` is the layer that actually matters: pure functions, 100%
tested, that have no idea whether they're running in a browser, a
test, or (in theory) a server. See `docs/FINANCIAL_LOGIC.md` for the
detail on each one.

## Why local-first

Every screen reads and writes the device's IndexedDB, so the app answers
at once and works offline. In production an account is required (D9,
audit 2026-11-15) and Supabase syncs that data across devices. Only a
build without the `VITE_SUPABASE_*` variables (local development, the e2e
suite) runs without an account; there the Supabase code isn't even
downloaded (see below).

Both repositories implement the same `Repository` interface
(`src/data/repository.ts`), so in theory the UI could be agnostic to
which one it's using — in practice, today the UI still reads from
Dexie directly (via `useLiveQuery`) for the live screens, and Supabase
is used for: authentication, explicit manual sync
(`data/sync/syncService.ts`), and push notifications. A full real-time
sync (where every screen reads indifferently from either repository)
is the natural extension if live multi-device support is needed later
— the data model and the interface are already ready for that, no
redesign would be needed.

## Code-splitting

Two heavy dependencies are split into their own chunks, loaded only
when needed:

- **The Analytics screen** — its charts are hand-drawn SVG (Recharts was
  removed), and the screen itself is loaded with `React.lazy()` in the router.
- **`@supabase/supabase-js`** (~150kB gzipped) — `getSupabase()` in
  `data/supabase/client.ts` imports it with a dynamic `import()`. If
  the Supabase variables are never configured, that code is never
  downloaded: a fully local user's initial bundle weighs ~59kB gzipped.

## Security: why Auth isn't optional if you use Supabase

Supabase's `anon key` ships in the JS every visitor downloads (and in
`.env.production`), so anyone who looks can see it. That's normal — it's
designed to be public. What protects the data is that every table has
Row Level Security (`supabase/migrations/0001_init.sql`) with a policy
that only allows reading/writing rows where `auth.uid() = user_id`.
Without a logged-in session, that key doesn't give anyone access to
anything.

## Notifications: why the trigger lives on the server

Documented in detail in `docs/NOTIFICATIONS.md` — summary: Safari on
iOS has no API for *scheduled* local notifications, so pg_cron + an
Edge Function + Web Push (VAPID) is the only architecture that
actually works, not a matter of preference.

## Data model

See `src/domain/types.ts` for the exact definitions. Entities:
`Settings`, `Category`, `PaymentMethod`, `Transaction`, `RecurringRule`,
`Budget`, `Reminder`. The Postgres schema
(`supabase/migrations/0001_init.sql`) is a snake_case mirror of these
same types — the conversion lives in `src/data/supabase/mappers.ts`,
with round-trip tests.
