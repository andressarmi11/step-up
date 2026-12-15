# Operación de Step Up (todo en planes gratis)

Guía corta para mantener la app viva sin pagar: Supabase Free, Cloudflare Workers Free, GitHub Actions gratis y Firebase (FCM) sin costo. Auditoría 1.3.0, propuesta 11.

## 1. Respaldo mensual (Supabase Free no tiene backups)

Una vez al mes, en la Mac (desde la carpeta del repo):

```bash
cd /Users/anfe/Projects/step-up && npx supabase db dump --linked -f respaldo-$(date +%Y-%m).sql --data-only
npx supabase db dump --linked -f esquema-$(date +%Y-%m).sql
```

Guarda los dos archivos fuera del repo (Drive o disco externo). Nunca los subas a GitHub: tienen datos de personas.

`db dump` necesita Docker Desktop (o Podman) abierto en la Mac; sin él falla con "docker: command not found". Sin Docker, el mismo respaldo sale con `pg_dump` (auditoría 2026-12-05, OPS-3):

```bash
brew install libpq   # una vez; deja pg_dump en /opt/homebrew/opt/libpq/bin
/opt/homebrew/opt/libpq/bin/pg_dump "<cadena de conexión>" --schema=public --data-only -f ~/respaldo-$(date +%Y-%m).sql
/opt/homebrew/opt/libpq/bin/pg_dump "<cadena de conexión>" --schema=public --schema-only -f ~/esquema-$(date +%Y-%m).sql
```

La cadena está en Supabase › Connect › "Session pooler" (`postgresql://postgres.<ref>:<clave>@…pooler.supabase.com:5432/postgres`); la clave es la de la base de datos (Project Settings › Database). Para un cambio solo de esquema (llaves, índices, `check`) basta además un archivo `deshacer-*.sql` con las definiciones de antes, como con la 0056 y la 0061.

### Registro de respaldos y restauraciones de prueba (OPS-6)

Un respaldo que nunca se restauró no está probado. Una vez, y luego cada 6 meses: restaurar el último dump en un proyecto Free temporal (pasos de abajo), abrir la app contra él y borrar el proyecto.

| Fecha | Qué | Resultado |
|---|---|---|
| 2026-12-08 | Último dump (`~/respaldo-2026-12.sql` en la Mac de Root, `pg_dump` 19 por Session pooler, `--no-comments`) | Hecho, antes de pegar 0067. Ojo: no correr un SQL con `alter` mientras corre un dump (se bloquean); si un dump se corta, su conexión puede quedar "idle in transaction" con las tablas tomadas: `select pg_terminate_backend(<pid>)` |
| — | Restauración de prueba | Pendiente |

### Restaurar un dump

1. Si el proyecto se perdió: crea uno nuevo en Supabase (Free), enlázalo con `npx supabase link --project-ref <ref>`.
2. Esquema: `npx supabase db query --linked -f esquema-AAAA-MM.sql` (o aplica `supabase/migrations/` en orden en el SQL Editor).
3. Datos: `psql "<cadena de conexión del proyecto>" -f respaldo-AAAA-MM.sql`.
4. Vuelve a poner los secretos (sección 3) y a desplegar las Edge Functions: `npx supabase functions deploy ingest send-reminders fx-rates`.
5. Si cambió la URL o la clave anon, actualiza `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en las variables de build del Worker en Cloudflare (Workers & Pages › step-up › Settings › Build) y `SUPABASE_URL` / `SUPABASE_ANON_KEY` en `wrangler.jsonc`, y despliega.

### SQL pegado a mano: registrar la migración (BE-5)

Lo aditivo (create, create or replace, create index, insert) se aplica por el conector de Supabase. Lo que lleva `drop`, `delete` o `alter … constraint` lo pega Root en el SQL Editor. **Después de cualquier pegada a mano**, en la Mac:

```bash
npx supabase migration repair --status applied <versiones>
```

y se anota aquí. Sin eso `migration list` miente y una futura `db push` volvería a correr archivos viejos.

| Fecha | Versiones | Cómo |
|---|---|---|
| 2026-11-15 | 0049–0055 | Pegadas a mano antes; registradas con `migration repair` |
| 2026-11-15 | 0056 (llaves `set null (columna)`, índices) | SQL Editor + `migration repair`; deshacer en `deshacer-0056.sql` del proyecto |

## 1b. UVT nueva cada diciembre (Resumen para la renta)

La DIAN publica la UVT del año siguiente a mediados de diciembre. Agrégala en
`src/features/renta/renta.ts` (`UVT`) con su resolución, en un PR PATCH. Sin
ella, el año nuevo usa la última UVT conocida y la pantalla lo dice.

## 2. Que Supabase Free no se pause

Supabase pausa un proyecto Free tras 7 días sin actividad. El cron interno (`send-reminders-every-10-min`, `fx-rates-daily`) ya lo mantiene activo, pero conviene un monitor externo gratis que además avise si la app se cae:

- UptimeRobot (plan Free, cada 5 min) con dos monitores HTTP(S):
  - `https://stepup-finance.com/` (la app).
  - `https://<ref>.supabase.co/auth/v1/health` con el encabezado `apikey: <clave anon>` (la base).
- Alerta por correo al dueño.

## 3. Secretos y cómo rotarlos

| Secreto | Dónde vive | Cómo rotarlo |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions (lo pone Supabase) | Supabase › Project Settings › API › "Roll" la clave; las funciones la toman solas. Nunca va en la app ni en el Worker. |
| Clave anon (`VITE_SUPABASE_ANON_KEY`, `SUPABASE_ANON_KEY`) | Variables de build de Cloudflare y `wrangler.jsonc` | Es pública por diseño (RLS protege). Si se rota: actualizar las dos y desplegar. |
| `CRON_SECRET` | Secreto de función **y** Vault (`cron_secret`) | `npx supabase secrets set CRON_SECRET=<nuevo>` y en el SQL Editor: `select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), '<nuevo>');` Los dos deben ser iguales o los recordatorios dejan de salir. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Secretos de función + `VITE_VAPID_PUBLIC_KEY` en las variables de build de Cloudflare | `npx web-push generate-vapid-keys`, poner los tres secretos y la pública en Cloudflare, desplegar. Cada iPhone debe volver a activar las notificaciones. |
| `FCM_SERVICE_ACCOUNT` | Secreto de función (`ingest`, `send-reminders`) | Firebase › Cuentas de servicio › nueva clave JSON; `npx supabase secrets set FCM_SERVICE_ACCOUNT="$(cat clave.json)"`; borrar la vieja en Google Cloud. |
| Claves de los Atajos (`ingest_tokens`) | Solo el hash en la base | Cada persona genera otra en Ajustes › Atajos; la anterior deja de servir. |
| Keystore de Android | Fuera del repo | Sin ella no se puede actualizar la app en Play. Respaldarla junto al dump. |

Regla: los comandos de producción (`secrets set`, `functions deploy`, `db query --linked`) los corre Root en la Terminal de la Mac, no Claude.

## 4. Cupo gratis de IA (Workers AI)

Workers AI Free da 10.000 neuronas al día. Para enterarse antes de que se acabe:

- Cloudflare › Notifications › Add › "Workers AI" o "Usage based billing" (según lo que ofrezca la cuenta Free) con aviso por correo.
- Revisa de vez en cuando Cloudflare › AI › Workers AI › Analytics.
- Confirma que la cuenta sigue en **Workers Free**: en Free, pasar el límite falla en vez de cobrar.

## 4b. Claude (respuestas profundas de Step up IA) (OPS-8)

Crédito prepagado de US$5 en Anthropic, sin recarga automática, detrás de `claude_take_quota` (0052: 3 por persona al día, 10 al día, 150 al mes; los topes viven en `claude_limits`). Para ver el uso, en el SQL Editor:

```sql
select day, count from public.claude_usage_global order by day desc limit 31;
select sum(count) from public.claude_usage_global where day >= date_trunc('month', current_date);
```

- El saldo y la fecha de vencimiento del crédito están en console.anthropic.com › Billing; anotar aquí la fecha de vencimiento cuando se recargue.
- Si el crédito se acaba, la app sigue con las reglas y Workers AI: no se rompe nada.

## 5. Métricas agregadas (sin rastreo)

La vista `owner_stats.metrics` (migración `0053_owner_metrics.sql`) cuenta, sin datos por persona: personas, activas en 7 y 30 días, con buzón, con atajo, meses que cerraron en positivo, uso de IA y de dictado. Solo el dueño la ve, en el SQL Editor:

```sql
select * from owner_stats.metrics;
```

La app no puede leerla: el esquema no está expuesto y `anon`/`authenticated` no tienen permiso.

## 6. GitHub Actions (2.000 minutos gratis al mes)

- El CI corre solo en los PR, no en cada push a `main` ni en PR de solo docs o grafo.
- El APK se construye **solo a mano** (Actions › Android › Run workflow), una vez, cuando hay que repartir uno.
- Las pruebas del teléfono en WebKit (Actions › Phone › Run workflow) se corren a mano antes de cada versión MINOR (D8).
- No relanzar CI sin un cambio.

## 7. Si algo se cae

| Síntoma | Primer paso |
|---|---|
| La app no carga | Cloudflare › Workers › `step-up` › Deployments: volver al despliegue anterior (Rollback). |
| No llegan recordatorios | SQL Editor: `select * from cron.job_run_details order by start_time desc limit 10;` y revisar `CRON_SECRET` (sección 3). |
| El buzón no recibe | Supabase › Edge Functions › `ingest` › Logs. |
| Proyecto pausado | Supabase › Restore project (Free lo permite hasta 90 días). |
| La app falla para alguien | Cloudflare › Workers › `step-up` › Logs (Workers Logs): buscar `app-error`. Cada aviso trae tipo (`render` = pantalla de error, `rejection` = promesa sin atender), mensaje, primeras líneas del stack, versión, plataforma y ruta, sin datos personales. Llega como mucho uno por sesión y tipo. |

La API del Worker (`/api/*`) no manda cabeceras CORS (solo la llama la propia web y la app nativa con CapacitorHttp) y responde 413 a cuerpos grandes. El límite por IP es la regla gratis de Cloudflare `api-por-ip`, activa desde el 2026-11-16 (auditoría SEC-5): Security › Security rules › Rate limiting rules (enlace directo: `https://dash.cloudflare.com/?to=/:account/:zone/security/security-rules`). URI Path starts with `/api/`, 30 peticiones por 10 s por IP, acción Block por 10 s. El plan gratis permite una sola regla, con periodo y bloqueo fijos de 10 s. Solo cubre `/api/assistant`, `/api/transcribe` y `/api/error`; ingest y la sincronización van directo a Supabase. Para probarla hay que reusar una conexión (la IP de salida puede cambiar en cada una): `curl -s $(for i in $(seq 45); do echo "-o /dev/null"; done) -w '%{http_code} ' $(for i in $(seq 45); do echo https://stepup-finance.com/api/x; done)` da 30 veces 200 y luego 429.

## 8. Solicitudes de datos personales (Ley 1581)

La política promete responder consultas en 10 días hábiles y reclamos o bajas en 15. Para cada solicitud que llegue a andresarmi11@gmail.com:

1. **Verificar** que la pide el titular: responder **desde y hacia el correo de la cuenta**. Si escribe desde otro correo, pedirle que escriba desde el de su cuenta.
2. **Registrar** (fuera del repo, por ejemplo una hoja en Drive): fecha de recibido, correo, tipo (consulta, corrección, baja, export), fecha de respuesta.
3. **Buscar** el usuario en el SQL Editor:

   ```sql
   select id, email, created_at from auth.users where lower(email) = lower('correo@ejemplo.com');
   ```

4. **Exportar** (consulta o antes de una baja, si la pide). Cada consulta en el SQL Editor y descargar como CSV:

   ```sql
   -- reemplazar :uid por el id del paso 3
   select * from public.transactions    where user_id = ':uid';
   select * from public.categories      where user_id = ':uid';
   select * from public.payment_methods where user_id = ':uid';
   select * from public.recurring_rules where user_id = ':uid';
   select * from public.budgets         where user_id = ':uid';
   select * from public.settings        where user_id = ':uid';
   select * from public.consents        where user_id = ':uid';
   select * from public.shared_members  where user_id = ':uid';
   ```

5. **Dar de baja** (migración 0059): hace lo mismo que "Eliminar mi cuenta" en la app, aunque tenga saldos en compartidas (quedan congelados a su nombre para los demás) y guarda la prueba de sus aceptaciones sin el correo (`consents_archive`, 2 años):

   ```sql
   select public.admin_delete_account(':uid');
   ```

   Solo funciona en el SQL Editor: la app no tiene permiso para llamarla.
6. **Responder** al titular cuando esté hecho y anotar la fecha en el registro.

## 9. Migraciones aplicadas a mano

Estado comprobado en prod el 2026-12-11 (auditoría 2026-12-11, `list_migrations` y permisos, solo lectura).

| Migración | Cómo | Estado |
|---|---|---|
| 0057 settings por campo | Conector | Aplicada y registrada (2026-11-16) |
| 0058 compartidas: enlace, sacar, invitar | Conector | Aplicada y registrada (aparece dos veces: `0058` y `20261116013713_0057_shared_link_control`) |
| 0060 parte A (cupos con candado) | Conector | Aplicada y registrada (`0059a_quota_lock`) |
| 0059 eliminar cuenta siempre + `consents_archive` | SQL Editor (Root) | Aplicada y registrada |
| 0060 parte B (purga a 40 días) | SQL Editor (Root) | Aplicada y registrada |
| 0061 topes por fila | SQL Editor (Root) | Aplicada y registrada (6 `*_size_check`). Deshacer: `supabase/manual/deshacer-0061.sql` |
| 0062 fuera API vieja de Compartidas | SQL Editor (Root) | Aplicada y registrada |
| 0063 avisos diarios | Conector | Aplicada y registrada (2026-11-24) |
| 0064 vista de Inicio | Conector | Aplicada y registrada |
| 0065 el aviso de las 8 p. m. se calla a los 14 días | Conector | Aplicada y registrada como `20261205192822` (`migration list` la muestra con ese nombre) |
| 0066 `pay_on` (mover un movimiento) | Conector | Aplicada y registrada como `20261208024747` |
| 0067 topes en `push_subscriptions` y `deletions` | SQL Editor (Root), 2026-12-08, tras el dump | Aplicada y registrada como `0067` (2 `check … not valid`). Deshacer: `supabase/manual/deshacer-0067.sql` |
| 0068 `carry_manual` (saldo a favor escrito a mano) | Conector, 2026-12-10 | Aplicada y registrada como `20261210184804` |
| 0069 congelar cuentas compartidas | Conector, 2026-12-11 (Root dio el OK) | Aplicada y registrada como `20261211163257`. Deshacer: `supabase/manual/deshacer-0069.sql`. `send-reminders` v22 e `ingest` v37 redesplegadas el 2026-12-11 17:33 UTC |
| 0070 sin permisos de tabla en `shared_freezes`/`shared_notices` | Conector, 2026-12-11 (Root dio el OK, D4) | Aplicada y registrada como `20261211193801`. Solo `revoke`. Deshacer en el comentario del archivo |

| 0071 la purga diaria borra avisos de congelar de más de 30 días | Conector, 2026-12-14 (Root: "Lo de SQL lo haces tú"; 0 filas de más de 30 días) | Aplicada y registrada como `20261214213159` |
| 0074 Reglas del Buzón (`inbox_rules`, `inbox.rule_id`, resumen de las 10 a. m.) | Conector, 2026-12-15 | Aplicada y registrada como `20261215023033` (nombre `0072_inbox_rules`, antes de renumerarla). Aditiva. Deshacer en el comentario del archivo. Redesplegar `ingest` y `send-reminders` (pushText.gen.js) |

Antes del próximo SQL pegado a mano (`drop`, `delete`, `alter … constraint`): un dump nuevo (§1); el último es del 2026-12-08, de antes de 0068-0070 (las tres solo agregan o quitan permisos).

Tras pegar a mano: `npx supabase migration repair --status applied <versiones>` y poner la fecha aquí.
