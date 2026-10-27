# Auditoría total — Mesa D+E (Back y Seguridad) — Step Up 1.0.3

Fecha: 2026-10-26 · Solo lectura (código en `main` 4efb765 + Supabase en vivo
`xuguvoikrxzvklflikdh`: advisors, migraciones, tablas, políticas y grants con
consultas de solo lectura). No se repite lo ya resuelto en
`seguridad/informe.md` (2026-10-25).

**Resumen:** nada crítico ni alto. Ningún usuario puede leer ni tocar datos de
otro: `consents` y `trips` tienen RLS y políticas por `auth.uid()`, las
funciones nuevas son `security definer` con `search_path = ''`, y `anon` no
tiene permisos en ninguna de las dos. Lo más importante es **D-1**: los viajes
no van en el respaldo. Le siguen **D-2** (registro de migraciones desfasado en
producción) y **D-3** (iOS sin textos de permiso de micrófono).

## Verificado y en orden

- **0042 consents**: RLS, select/insert solo propios, sin update ni delete;
  `anon` revocado; la función del trigger tiene `search_path = ''` y
  `revoke all` a public, anon y authenticated. Confirmado en producción.
- **0043/0045**: los checks `payment_methods_network_check` y `_color_check`
  están en producción; el mapper solo acepta valores válidos al bajar.
- **0044 trips**: RLS con select, insert y update propios; tope de 4 KB en
  `data`; `anon` revocado (en producción, `anon` no tiene grants). No tiene
  política delete: es a propósito, porque se borra con `deleted_at`, igual que
  los bolsillos.
- **Borrado de cuenta**: `trips`, `consents`, `savings_pockets/moves`,
  `payment_methods` y `push_subscriptions` cuelgan de `auth.users` con
  `on delete cascade`. `delete_account` (0040) sale antes de las compartidas.
  El cliente vacía todas las tablas de Dexie (`clearLocalDevice`, `db.tables`).
- **Sync** (`src/data/supabase/mappers.ts:68-130,168-191,217-282`,
  `src/data/sync/pockets.ts`): `tripId`, `fundedAmount`, `color`, `network`,
  `extraCurrencies` y `payDayShift` suben y bajan. Para quitar un valor se
  manda `null`, no `undefined` (`local/trips.ts:34`, `TransactionForm.tsx:334`),
  así que el borrado viaja. Los viajes se sincronizan como los bolsillos (LWW +
  `deleted_at`).
- **Respaldo**: las claves de los zod de Transaction, PaymentMethod, Category,
  RecurringRule, Settings, Budget y Reminder coinciden 1:1 con los tipos de
  dominio (comparación automática). Falta Trip, ver D-1.
- **CSP** (`public/_headers:11`): no hay terceros nuevos sin declarar. Las
  únicas salidas en `src` son Supabase, open.er-api.com y Turnstile; `wa.me`
  es `window.open` (navegación) y los atajos son del mismo origen.
- **Android**: solo pide INTERNET y POST_NOTIFICATIONS, `allowBackup=false`,
  FileProvider no exportado.
- **Funciones SD expuestas** (advisor 0029, 22 avisos): son las RPC
  previstas. Todas exigen sesión y membresía; `shared_materialize` limita
  `p_today` a ±1 día.
- **`npm audit --omit=dev`**: solo react-router 6 (2 moderadas, ya conocida en
  el informe previo, #7). Nada nuevo.

## Hallazgos

| Id | Grav. | Dónde | Hallazgo | Arreglo propuesto | SQL |
|---|---|---|---|---|---|
| D-1 | **P1 / Media** | `src/data/local/localRepository.ts:174-192`, `src/data/backup/schema.ts:263-278`, `src/data/backup/replaceCloud.ts:36-51,102,168,185-196`, `exportImport.ts:156-214` | **Los viajes no van en el respaldo.** `exportAll` no exporta `db.trips`, `BackupSchema` no tiene `trips` y la restauración (local y nube) no los toca. Al restaurar en un dispositivo o cuenta sin la nube, los gastos quedan con `tripId` de un viaje que no existe, y se pierden nombre, fechas, presupuesto y fondo. En "reemplazar" tampoco se cierran los viajes de la nube que el respaldo no trae. | Agregar `TripSchema` (id, name, startDate, endDate, budget?, fund?{pocketId nullable, amount nullable}, autoTag, createdAt, updatedAt, deletedAt?) y `trips: z.array(TripSchema).default([])`; exportar sin los borrados; sumarlo a `exportImport` y `replaceCloud` (con `endMissing`), y subir a `schemaVersion: 3`. Test de ida y vuelta y e2e de respaldo con viaje. MINOR. | No |
| D-2 | P2 / Baja | Supabase `list_migrations` | **Registro de migraciones desfasado.** En producción el historial termina en `0041`. `0042`–`0045` están aplicadas (tablas, columnas, checks, trigger y políticas verificadas), pero se pegaron a mano y no quedaron registradas. Además hay entradas duplicadas con timestamp (`20261014…`, `20261019…` para 0029–0035). Un `supabase db push` o un proyecto nuevo intentaría volver a aplicarlas (son re-ejecutables, pero el drift esconde errores). | Registrar 0042–0045 en `supabase_migrations.schema_migrations` (solo `insert` de versión y nombre, sin DDL), o documentar en `docs/` que se aplica por SQL Editor y que el historial no es fuente de verdad. No correr `db push`. | Sí, solo `insert` en la tabla de historial; **sin `delete`** (no tocar las duplicadas) |
| D-3 | P2 / Media (tiendas) | `ios/App/App/Info.plist` (no hay claves `NS*UsageDescription`), `src/lib/speech.ts:44-48` | **iOS sin `NSMicrophoneUsageDescription` ni `NSSpeechRecognitionUsageDescription`.** `hasDictation()` muestra el botón de dictar siempre que exista `webkitSpeechRecognition`, y WKWebView lo expone desde iOS 14.5. Si se usa el micrófono en la app nativa sin esas claves, iOS cierra la app (TCC) y App Review la rechaza. | Agregar las dos claves en es/en (`InfoPlist.strings`), o esconder el dictado en iOS nativo. Probar en dispositivo. PATCH. | No |
| D-4 | P2 / Baja | `supabase/functions/ingest/index.ts:148,279`; `_shared/fcm.ts:46,72`; `push_subscriptions.endpoint` (`0002:8`, sin check) | **El endpoint de push no se valida y el error vuelve al que llama.** Un usuario puede guardar como `endpoint` cualquier URL (también `http://`). Después `ingest` (con su propia clave) hace un POST desde la Edge Function a esa URL y le **devuelve el cuerpo del error** (`push.errors`). Es un SSRF con lectura parcial, solo contra internet pública y solo con su cuenta. El texto de error de OAuth/FCM también va en la respuesta. | (a) Check en BD: `endpoint ~ '^(fcm:[A-Za-z0-9:_-]{20,4096}\|https://(fcm\.googleapis\.com\|updates\.push\.services\.mozilla\.com\|web\.push\.apple\.com\|[a-z0-9.-]+\.notify\.windows\.com)/)'` (antes, `select` de las filas que no cumplen; hoy hay 6). (b) En `ingest`, responder solo `{subscriptions, sent}` y dejar `errors` en `console.error`. PATCH + redeploy de `ingest`. | Sí, `alter table … add constraint … not valid` + `validate`; **sin `delete`** si las 6 filas cumplen (si alguna no, borrarla sí lleva `delete`) |
| D-5 | P3 / Baja | `supabase/functions/ingest/index.ts:226-239` | **El camino "comercio ignorado" no tiene tope.** El duplicado y el comercio ignorado se revisan **antes** del límite de 20/min y 300 pendientes. Con una clave filtrada se pueden insertar filas `discarded` sin límite (la limpieza de 15 días las borra después). | Mover el conteo de ráfaga antes de esos dos caminos y contar todas las filas del último minuto, no solo las pendientes. PATCH + redeploy. | No |
| D-6 | P3 / Baja | `supabase/functions/ingest/index.ts:178` | El tope de 16 KB solo mira `content-length`: un POST chunked sin esa cabecera hace `req.json()` del cuerpo entero. | Leer con `req.text()` cortando a `MAX_BODY_BYTES`, o rechazar POST sin `content-length`. | No |
| D-7 | P3 / Baja | `0042_consents.sql:547-549` (prod: `authenticated` tiene DELETE, REFERENCES, TRIGGER en consents; DELETE en trips) | Los grants no siguen la línea de 0038: `consents` conserva `references, trigger, delete` para `authenticated`. RLS lo cubre (no hay política delete), pero 0038 los quita en el resto. Además, si `consent_version` llega vacío, el check `length between 1 and 20` hace fallar el **registro** entero (`0042:556-560`). | `revoke delete, trigger, references on public.consents from authenticated;` y en el trigger exigir `length(m->>'consent_version') between 1 and 20` antes de insertar. | Sí (revoke + `create or replace function`); **sin `delete`** |
| D-8 | P3 / Baja | `0043:580`, `0044:598-599` | No hay integridad en la BD para lo nuevo: `settings.extra_currencies` no tiene tope ni formato (el respaldo sí: `^[A-Z]{3}$`, máx. 60), `transactions.funded_amount` acepta negativos y no hay tope de filas por usuario en `trips`, `savings_pockets` ni `savings_moves`. | Checks `not valid`: `extra_currencies is null or (cardinality(extra_currencies) <= 60)`, `funded_amount is null or funded_amount >= 0`. | Sí; **sin `delete`** |
| D-9 | P3 / Info | `0009:84-86` (`cleanup_expired`) | Los `trips`, bolsillos y movimientos borrados (`deleted_at`) se guardan para siempre. Esto va contra la minimización de datos (Ley 1581). | En `cleanup_expired`, purgar `deleted_at < now() - 180 days`, el mismo plazo que las tombstones. | Sí, **lleva `delete`** (`delete from public.trips/savings_pockets/savings_moves/savings_plans where deleted_at < now() - interval '180 days'`) |
| D-10 | P3 / Info | `android/app/google-services.json:18` (y el APK público en `public/descargas/`) | La API key de Firebase está commiteada. Es pública por diseño, pero conviene restringirla. | En Google Cloud Console → Credenciales, restringir la key a Android (paquete y SHA-1 de la firma de Play) y solo a las APIs de FCM/Installations. | No |
| D-11 | P3 / Info | Advisor `duplicate_index` | `transactions_pkey` y `transactions_user_id_id_key` son índices idénticos. Ojo: el FK de `reminders` (`user_id, transaction_id`) puede depender de la constraint única. | Revisar `pg_depend` antes; si se quita, cambiar el FK al PK. Hay 15 FKs sin índice (advisor): con 432 filas no importa todavía. | Sí (DDL), **sin `delete`** |
| D-12 | P3 / Info | `supabase/functions/send-reminders/index.ts:39-45` | `setVapidDetails` se llama al cargar el módulo con `!`. Si faltan los secrets VAPID, la función falla en cada llamada, incluso para las push FCM, que no los necesitan. `ingest` sí lo maneja bien. | Moverlo dentro del handler con un try, como en `ingest`. | No |

Sigue pendiente del informe anterior (acción de Root): keystore de pruebas en
el repo y en `assetlinks.json` (#3), *Leaked password protection* apagada
(#8, el advisor la sigue marcando), react-router 6 (#7) y `pg_net` en
`public` (#13).

## Orden sugerido

1. D-1 (respaldo de viajes) — PR propio, MINOR.
2. D-3 (permisos iOS) — antes de subir a TestFlight.
3. D-4 + D-5 + D-6 + D-12 — un PR de Edge Functions, PATCH; redeploy de
   `ingest` y `send-reminders` (con OK de Root).
4. D-7 + D-8 (+ D-4a) — una migración 0046 re-ejecutable, sin `delete`.
5. D-2, D-9, D-10, D-11 — operación y limpieza.
