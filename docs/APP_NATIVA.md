# Android and iOS app (Capacitor)

Step up is one web app. The Android and iOS apps are that same app wrapped
with [Capacitor](https://capacitorjs.com): `android/` and `ios/` are the
native projects, `capacitor.config.json` ties them together. The Flutter
port that used to live in `mobile/` was dropped (2026-10-25).

## How it works

- `npm run build:android` / `npm run build:ios` build the web app with
  `VITE_NATIVE=1` and copy it into the native project. The files travel
  inside the app: it opens without network and isn't a "website in a box"
  (what Apple rejects under guideline 4.2).
- Inside the app the page is served as `https://stepup-finance.com`
  (`server.hostname`). Supabase, the Turnstile captcha, the email links and
  the invite links all see the real domain, so nothing changes for them.
- `VITE_NATIVE=1` turns off what only makes sense on the web: the service
  worker, Web Push and the desktop landing.
- Notifications: the WebView has no Web Push. Reminders are local
  notifications (`src/lib/nativeNotifications.ts`, @capacitor/local-notifications):
  after every sync and at start the app schedules the next 60 still due.
  Inicio asks once (our sheet, then the system's prompt); Ajustes ›
  Notificaciones is the same switch as on the web. Server-made notices
  (Atajos/SMS) reach Android by FCM (`src/lib/nativePush.ts`,
  `supabase/functions/_shared/fcm.ts`): the token is saved in
  push_subscriptions as `fcm:<token>` and ingest sends to it; send-reminders
  skips those rows (the phone rings reminders locally). It turns on by
  itself once `android/app/google-services.json` is committed (VITE_FCM in
  vite.config.ts; without it registering would crash the app) and needs the
  Supabase secret `FCM_SERVICE_ACCOUNT` (Firebase › Project settings ›
  Service accounts › Generate new private key, the whole JSON). Firebase
  project: package `com.stepupfinance.app`.
- Avisos del banco (Android only, 1.3.0): Android's version of the iOS SMS
  Shortcut. `BankNotificationService` (a NotificationListenerService in
  `android/app/src/main/java/.../`) reads each notification that carries
  the bank's word (the SMS in Mensajes, or the bank's own app) and POSTs it
  to ingest as `origen: "sms"` with the device's own key (label
  "Android · Avisos del banco"); the server drops non-movements and
  duplicates. Ajustes › Avisos del banco (same route as Atajos de iOS) has
  the switch, the bank, and the way to "Acceso a notificaciones"
  (`BankNotificationsPlugin`, `src/lib/bankNotifications.ts`). An APK from
  the web hits Android's "restricted settings" for that access the first
  time: the screen explains "Permitir ajustes restringidos". No READ_SMS:
  Play restricts it. For Play, declare it in Data safety and keep the
  in-app explanation (prominent disclosure).
- No location: the plugin and its permissions were removed in 1.6.0
  (stores reject permissions the app doesn't use). Adding a permission
  means updating the legal texts, Data safety and the privacy labels.
- Privacy: `ios/App/App/PrivacyInfo.xcprivacy` (Apple's privacy manifest)
  and `ITSAppUsesNonExemptEncryption = false` in Info.plist (HTTPS only).
  The store forms (Data safety, privacy labels, age 18+) and the legal
  plan are in /mnt/project-files/legal/plan.md. Account deletion without
  the app: https://stepup-finance.com/legal/eliminar-cuenta.
- App Links: `public/.well-known/assetlinks.json` lets stepup-finance.com
  links (invites `/u/<code>`, the sign-up and new-password emails) open the
  Android app; `src/lib/native.ts` loads them inside it.
- Version: `package.json` drives the version name. Android's `versionCode`
  comes from the build: the Android workflow passes
  `VERSION_CODE = 100000 + run number` (always growing, even after the
  project was renumbered); a local build without `VERSION_CODE` falls back
  to `major*10000 + minor*100 + patch`. Building by hand in the cloud
  container: `VERSION_CODE=1000NN ./gradlew assembleDebug` with NN the next
  run number, or the phone refuses the update.
- Icons and splash come from `assets/` (`npx @capacitor/assets generate`).

## Test APK (today)

Only by hand: Actions → Android → Run workflow (it never runs on PRs or on
`main`, to save Actions minutes). On the run's page, under *Artifacts*,
`step-up-apk` is a zip with `step-up-<version>.apk`.

There is no public copy any more: the old one at `/descargas/step-up.apk`
was 1.4.1 (no 18+ gate, and its long rows stop syncing since migration
0061), so it was removed (audit 2026-12-09, NAT-1, Root's D5 a). It comes
back with the signed APK and the version notice (T-10/T-11 of 2026-11-15).

Installing on the phone: download the zip on the phone, open the `.apk`
inside, allow "Install unknown apps" for the browser/Files when Android
asks, and install. A newer APK installs over the old one and keeps the data,
because every test APK is signed with the same test key
(`android/keystores/dev.keystore`, committed on purpose: it is ONLY for
testing).

## What's left for Google Play

1. Google Play developer account (personal accounts must run a closed test
   with 12 testers for 14 days before going public).
2. Upload key: `keytool -genkeypair -keystore upload.jks -alias upload
   -keyalg RSA -keysize 2048 -validity 10000`. Keep it OUT of the repo; save
   it and its passwords as GitHub secrets.
3. Release build: `android/app/build.gradle` already signs with it when
   `STEPUP_KEYSTORE`, `STEPUP_KEYSTORE_PASSWORD`, `STEPUP_KEY_ALIAS` and
   `STEPUP_KEY_PASSWORD` are set; the bundle is `./gradlew bundleRelease`
   (an `.aab`). Add that job to the workflow once the secrets exist.
4. Play App Signing: add the SHA-256 that Play Console shows (App signing
   key) to `public/.well-known/assetlinks.json`, next to the test one.
5. Store listing: icon 512, feature graphic 1024×500, screenshots, the
   privacy policy URL (https://stepup-finance.com/legal/privacidad), the
   Data safety form and in-app account deletion (already in Ajustes).

## What's left for the App Store

1. Apple Developer Program (99 USD/year) and Xcode on the Mac:
   `npm run build:ios`, then open `ios/App/App.xcodeproj`, set the Team and
   archive.
2. Universal Links: an `apple-app-site-association` file in
   `public/.well-known/` and the Associated Domains capability
   (`applinks:stepup-finance.com`).
3. The captcha: iOS can't serve the app as `https://`, so Turnstile sees
   `capacitor://stepup-finance.com`. Check sign-in on a real iPhone first;
   if Turnstile refuses it, sign-in in the iOS app needs another route.
4. Native push (APNs) for the server-made notices on iOS (Android has FCM).
5. Today iPhone users use the web app from the home screen
   (https://stepup-finance.com in Safari); the `ios/` project is kept in
   sync by `npm run build:ios` but has never been archived or signed (NAT-4).
