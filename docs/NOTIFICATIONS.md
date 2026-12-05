# Notifications — how they work and how to turn them on

## Why this isn't trivial on iPhone

Before the guide, the facts that determined this architecture (verified
against the official documentation, not assumptions):

- The Push API on iOS is only available for web apps installed on the
  home screen from Safari — an open tab doesn't count, and no other
  browser on iOS works either (they all run on WebKit). Works from
  iOS 16.4.
- **There is no** API for *scheduled* local notifications in Safari.
  You can't tell the browser "notify me in 3 days" and have it happen
  even if the app is closed. Any tutorial that uses `setTimeout` for
  this is describing something that doesn't work.
- Therefore, the trigger has to live on a server, not on the phone.
  This app uses **pg_cron** (enabled by default on every Supabase
  project, including the free tier) to check every 10 minutes whether
  there are pending reminders, and **pg_net** to call an Edge Function
  that actually sends the push.

## Architecture

```
You save an expense with a future date
   → a row in `reminders` is created/updated LOCALLY (IndexedDB),
     with remind_at from domain/reminders/schedule.ts (reminderInstant):
     the transaction's own rule, 'none', or the general one (settings.reminder;
     absent = N days before at 9:00), in Colombia time (UTC-5, no DST)
   → sync uploads it to Postgres
     (it used to be written straight to the cloud, and offline it was
      lost silently: the upsert failed and nobody retried)
pg_cron, every 10 minutes
   → pg_net calls the `send-reminders` Edge Function
Edge Function
   → looks for due reminders: status 'scheduled' and remind_at in
     (now - 24 h, now], at most 500 per run
   → claims them in chunks of 100 with a conditional update
     (scheduled → sent): overlapping runs never send one twice
   → looks up the user's push_subscriptions
   → signs and sends a Web Push (VAPID protocol) to each subscription
   → Apple Push Notification service (APNs) — Safari routes it all through there
   → your iPhone
   → the ones no device received end up as 'failed'
   (hard caps in supabase/functions/send-reminders/policy.ts: batch size,
    10 s per push, 10 pushes in flight, 60 s of claiming per run; it never
    calls itself — leftovers wait for the next tick)
```

## Daily notices (1.35.0, adjusted in 1.37.3)

Two notices the server sends once a day, on by default and switched off
in Ajustes › Notificaciones (`settings.inbox_digest`, `settings.daily_nudge`,
saved in the account, so every device follows one switch). Two pg_cron jobs
(`inbox-digest-daily` 15:00 UTC, `daily-nudge-daily` 01:00 UTC) call
`send-reminders` with `{"digest": "inbox" | "nudge"}`.

- **10 a. m. — "Tienes N movimientos por confirmar"**
  (`inbox_digest_targets`, 0063): pending Buzón entries, at least one from
  the last 3 days, and a device with notifications.
- **8 p. m. — "¿Anotaste lo de hoy?"** (`daily_nudge_targets`, 0063 and
  0065): finished onboarding, nothing typed or received in the Buzón since
  midnight in Colombia, a device with notifications, and something added in
  the last 14 days (or onboarding finished in the last 14 days). After 14
  quiet days it stops; it comes back on its own once something is added.
- Both expire after 3 hours on every channel (Web Push `TTL`, FCM `ttl`,
  normal priority): a phone that was off doesn't get yesterday's nudge the
  next morning. Android failures are logged by the function.
- Times are Colombia's for everyone (Root's D6, 2026-12-05): the accounts
  today are in Colombia and Mexico. Revisit if people in other time zones
  join.
- On a device without push on, Ajustes shows both switches with a note that
  this device won't get them.
- The texts come from `pushText.gen.js` (only the `inbox.push*`,
  `inbox.digest*` and `nudge.*` keys): when it changes, redeploy `ingest`
  AND `send-reminders`.

## Limitations you have to accept

- **±10 minute precision**, not to the second — the cron runs every 10
  min. Enough for "you have a payment tomorrow" and for "30 minutes
  before".
- **A reminder more than 24 h late is never sent** (e.g. a pending
  expense entered for last week): late news is noise.
- Subscriptions that expire or become invalid (404/410 code from APNs)
  are deleted automatically by the Edge Function; if that happens,
  just turn them back on from Settings.
- If you uninstall and reinstall the PWA, your previous subscription
  is left orphaned — turn them on again after reinstalling.
- **Plan B always available:** the Dashboard shows "Upcoming payments"
  without depending on any push. If for whatever reason notifications
  don't arrive, that list never fails because it doesn't depend on
  the network or on permissions.
- In the European Union, Apple pulled web push support on iOS 17.4
  because of the DMA. Doesn't apply if you use the app from Colombia,
  it's documented here for completeness.

## Activation guide (for whoever administers the project)

### 1. Generate the VAPID keys

```bash
npx web-push generate-vapid-keys
```

This prints a pair of keys (shown here as placeholders: never paste real
ones in a file of the repo):

```
Public Key:
<CLAVE_PUBLICA_VAPID>

Private Key:
<CLAVE_PRIVADA_VAPID>
```

The **public** one goes in `.env.local` and in the GitHub Actions
secrets as `VITE_VAPID_PUBLIC_KEY` (it's public by design, it can go
in the bundle). The **private** one never touches the frontend or a
git file — it only goes in as an Edge Function secret (step 3).

### 2. Install the Supabase CLI and connect the project

```bash
npm install -g supabase
supabase login
supabase link --project-ref TU_PROJECT_REF   # lo ves en la URL del panel
```

### 3. Configure the Edge Function secrets

```bash
supabase secrets set VAPID_PUBLIC_KEY=<CLAVE_PUBLICA_VAPID>
supabase secrets set VAPID_PRIVATE_KEY=<CLAVE_PRIVADA_VAPID>
supabase secrets set VAPID_SUBJECT=mailto:tucorreo@dominio.com
supabase secrets set CRON_SECRET=$(openssl rand -hex 32)
```

`CRON_SECRET` is a value you make up yourself — it's the password
pg_cron uses to authenticate against your own function so nobody else
can trigger it by hand.

### 4. Deploy the function

```bash
supabase functions deploy send-reminders
```

### 5. Schedule the cron

Open `supabase/manual/0003_reminder_cron.sql`, replace:
- `TU-PROYECTO` with your real project reference.
- `REEMPLAZAR_CON_TU_CRON_SECRET` with the same value you used in
  `CRON_SECRET` above (ideally stored in Vault — the file has the
  alternative commented out).

Then paste it and run it in the Supabase panel's SQL Editor.

### 6. Test it

```bash
curl -X POST https://TU-PROYECTO.supabase.co/functions/v1/send-reminders \
  -H "Authorization: Bearer TU_CRON_SECRET"
```

It should respond `{"sent":0,"failed":0,"deferred":0}` if there are no overdue
reminders yet — that alone confirms the function is alive and
authenticating correctly.

### 7. Turn it on on your iPhone

With the app installed on the home screen (not in a Safari tab), go
to **Settings → Reminders → Enable reminders**, accept the
notifications permission. Done — the next expense with a future date
you log will already schedule its alert.
