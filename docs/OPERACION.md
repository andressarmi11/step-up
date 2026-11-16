# Operación de Step Up (todo en planes gratis)

Guía corta para mantener la app viva sin pagar: Supabase Free, Cloudflare Workers Free, GitHub Actions gratis y Firebase (FCM) sin costo. Auditoría 1.3.0, propuesta 11.

## 1. Respaldo mensual (Supabase Free no tiene backups)

Una vez al mes, en la Mac (desde la carpeta del repo):

```bash
cd /Users/anfe/Projects/step-up && npx supabase db dump --linked -f respaldo-$(date +%Y-%m).sql --data-only
npx supabase db dump --linked -f esquema-$(date +%Y-%m).sql
```

Guarda los dos archivos fuera del repo (Drive o disco externo). Nunca los subas a GitHub: tienen datos de personas.

### Restaurar un dump

1. Si el proyecto se perdió: crea uno nuevo en Supabase (Free), enlázalo con `npx supabase link --project-ref <ref>`.
2. Esquema: `npx supabase db query --linked -f esquema-AAAA-MM.sql` (o aplica `supabase/migrations/` en orden en el SQL Editor).
3. Datos: `psql "<cadena de conexión del proyecto>" -f respaldo-AAAA-MM.sql`.
4. Vuelve a poner los secretos (sección 3) y a desplegar las Edge Functions: `npx supabase functions deploy ingest send-reminders fx-rates`.
5. Si cambió la URL o la clave anon, actualiza `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en GitHub (Settings › Secrets) y `SUPABASE_URL` / `SUPABASE_ANON_KEY` del Worker en Cloudflare, y despliega.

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
| Clave anon (`VITE_SUPABASE_ANON_KEY`, `SUPABASE_ANON_KEY`) | GitHub Secrets (build) y Worker | Es pública por diseño (RLS protege). Si se rota: actualizar GitHub y Cloudflare y desplegar. |
| `CRON_SECRET` | Secreto de función **y** Vault (`cron_secret`) | `npx supabase secrets set CRON_SECRET=<nuevo>` y en el SQL Editor: `select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), '<nuevo>');` Los dos deben ser iguales o los recordatorios dejan de salir. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Secretos de función + `VITE_VAPID_PUBLIC_KEY` en GitHub | `npx web-push generate-vapid-keys`, poner los tres secretos y la pública en GitHub, desplegar. Cada iPhone debe volver a activar las notificaciones. |
| `FCM_SERVICE_ACCOUNT` | Secreto de función (`ingest`, `send-reminders`) | Firebase › Cuentas de servicio › nueva clave JSON; `npx supabase secrets set FCM_SERVICE_ACCOUNT="$(cat clave.json)"`; borrar la vieja en Google Cloud. |
| Claves de los Atajos (`ingest_tokens`) | Solo el hash en la base | Cada persona genera otra en Ajustes › Atajos; la anterior deja de servir. |
| Keystore de Android | Fuera del repo | Sin ella no se puede actualizar la app en Play. Respaldarla junto al dump. |

Regla: los comandos de producción (`secrets set`, `functions deploy`, `db query --linked`) los corre Root en la Terminal de la Mac, no Claude.

## 4. Cupo gratis de IA (Workers AI)

Workers AI Free da 10.000 neuronas al día. Para enterarse antes de que se acabe:

- Cloudflare › Notifications › Add › "Workers AI" o "Usage based billing" (según lo que ofrezca la cuenta Free) con aviso por correo.
- Revisa de vez en cuando Cloudflare › AI › Workers AI › Analytics.
- Confirma que la cuenta sigue en **Workers Free**: en Free, pasar el límite falla en vez de cobrar.

## 5. Métricas agregadas (sin rastreo)

La vista `owner_stats.metrics` (migración `0053_owner_metrics.sql`) cuenta, sin datos por persona: personas, activas en 7 y 30 días, con buzón, con atajo, meses que cerraron en positivo, uso de IA y de dictado. Solo el dueño la ve, en el SQL Editor:

```sql
select * from owner_stats.metrics;
```

La app no puede leerla: el esquema no está expuesto y `anon`/`authenticated` no tienen permiso.

## 6. GitHub Actions (2.000 minutos gratis al mes)

- El CI corre solo en los PR, no en cada push a `main`.
- El APK se construye una vez, en el último PR de un lote.
- No relanzar CI sin un cambio.

## 7. Si algo se cae

| Síntoma | Primer paso |
|---|---|
| La app no carga | Cloudflare › Workers › `step-up` › Deployments: volver al despliegue anterior (Rollback). |
| No llegan recordatorios | SQL Editor: `select * from cron.job_run_details order by start_time desc limit 10;` y revisar `CRON_SECRET` (sección 3). |
| El buzón no recibe | Supabase › Edge Functions › `ingest` › Logs. |
| Proyecto pausado | Supabase › Restore project (Free lo permite hasta 90 días). |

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

| Migración | Cómo | Fecha |
|---|---|---|
| 0058 compartidas: enlace, sacar, invitar | Conector | 2026-11-16 |
| 0060 parte A (cupos con candado) | Conector | 2026-11-16 |
| 0059 eliminar cuenta siempre + `consents_archive` | SQL Editor (Root) | pendiente |
| 0060 parte B (purga a 40 días) | SQL Editor (Root), tras un dump | pendiente |
| 0061 topes por fila | SQL Editor (Root), 7 días después de 1.31.0 en prod | pendiente |

Tras pegar a mano: `npx supabase migration repair --status applied <versiones>` y poner la fecha aquí.
