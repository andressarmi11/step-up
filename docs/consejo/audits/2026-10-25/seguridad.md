# Auditoría de seguridad — Step Up (2026-10-25)

Revisión de inicio a fin: base de datos en producción (RLS, permisos,
funciones), Edge Functions, secretos en el repo y su historial,
dependencias, frontend (XSS, service worker, cabeceras), compartidas,
borrado de cuenta y app nativa. Se revisó el proyecto Supabase en vivo, no
solo las migraciones.

**Resultado:** no hay ninguna vulnerabilidad crítica ni alta explotable hoy.
Ningún usuario puede leer ni modificar datos de otro. Lo que se encontró es
endurecimiento (defensa en profundidad) y dos puntos que requieren acción
de Root antes de publicar en tiendas.

## Lo que está bien (verificado)

- **RLS** activo en las 21 tablas públicas. Las tablas personales filtran
  por `auth.uid() = user_id` en select/insert/update/delete. Las de
  compartidas solo se leen siendo miembro activo, y no tienen permisos de
  escritura: toda escritura pasa por funciones del servidor.
- **Funciones SECURITY DEFINER**: todas con `search_path` fijo (vacío o
  `public`). Ninguna ejecutable sin sesión. Las internas (`shared_put_expense`,
  `shared_net`, `cleanup_expired`, etc.) no son ejecutables ni por usuarios
  con sesión. Cada función de compartidas verifica membresía activa; editar
  exige ser el creador; saldar exige ser una de las dos partes y no pagar más
  de lo que se debe; pagador y partes deben ser del mismo grupo.
- **Invitaciones**: código de 8 caracteres de un alfabeto de 32 (40 bits,
  aleatorio criptográfico, sin sesgo). Invitar a alguien solo es posible si
  ya comparten otra cuenta (no hay directorio de usuarios). Reclamar una
  invitación por correo usa el correo del JWT, y los correos se confirman
  (`enable_confirmations = true`).
- **Borrado de cuenta**: `delete_account()` solo borra al usuario de la
  sesión; todos sus datos personales se borran en cascada. En compartidas
  el historial se conserva sin el usuario (decisión de producto).
- **Edge Functions**:
  - `ingest`: clave por atajo (24 bytes aleatorios), guardada solo como
    hash SHA-256; tope de cuerpo y de 2.000 caracteres; 429 por ráfaga y
    por bandeja llena; misma respuesta para clave inexistente o equivocada;
    solo puede *agregar* a la bandeja del dueño. Sin CORS: una web ajena no
    puede leer sus respuestas.
  - `send-reminders` y `fx-rates`: solo con `CRON_SECRET` (comparación en
    tiempo constante, rechaza si no hay secret). El secret vive en Vault,
    no en el texto de los cron jobs.
- **Secretos**: el historial completo no tiene claves de servicio, secret
  keys, claves privadas VAPID de producción ni tokens. Solo hay claves
  públicas por diseño (anon key, Turnstile site key, VAPID pública). `.env`
  está en `.gitignore`.
- **XSS**: no hay `dangerouslySetInnerHTML`, `innerHTML`, `eval` ni
  `document.write` en el código; React escapa todo lo que muestra.
- **Auth**: redirecciones solo a dominios propios (se quitó localhost),
  contraseña mínima de 8, captcha Turnstile en el registro e inicio.
- **iOS**: sin excepciones de ATS (todo por HTTPS). Android: sin tráfico en
  claro (targetSdk 36), FileProvider no exportado.

## Hallazgos y qué se hizo

| # | Severidad | Hallazgo | Estado |
|---|---|---|---|
| 1 | Media | Sin Content-Security-Policy: un XSS futuro podría cargar scripts de cualquier sitio. | **Corregido**: CSP y HSTS en `public/_headers`, probada en navegador (registro con captcha y landing) sin bloqueos. |
| 2 | Media | Android `allowBackup="true"`: la sesión y los datos cacheados viajaban en el respaldo de Google y en la transferencia entre teléfonos. | **Corregido**: `allowBackup="false"` y reglas de extracción que excluyen todo. |
| 3 | Media | El keystore de pruebas y su contraseña están en el repo, y su huella está en `assetlinks.json`: quien tenga el repo puede firmar una app que capture los enlaces de stepup-finance.com (incluido el de nueva contraseña) o "actualizar" el APK de prueba. El repo es privado, por eso no es alta. | **Acción de Root** antes de tiendas (abajo). |
| 4 | Baja | Un enlace `https://stepup-finance.com//otro.sitio` que abre la app nativa la mandaba a otro sitio. | **Corregido** en `src/lib/native.ts`. |
| 5 | Baja | Tocar una notificación podía abrir una URL externa si el push la traía (solo con la clave privada VAPID). | **Corregido** en `public/push-sw.js`: solo páginas de la app. |
| 6 | Baja | El rol sin sesión (`anon`) tenía todos los permisos en las tablas de usuario (RLS devolvía cero filas) y todos tenían `TRUNCATE`, que salta RLS (no expuesto por la API). | **Migración 0038** lista; pegar en Supabase (abajo). |
| 7 | Baja | Dependencias: vite, zod (agotamiento de memoria), source-map-js y otras con avisos. | **Corregido** con `npm audit fix` dentro de rango. Quedan: react-router 6 (redirección abierta con `\` en `<Link>`; la app no pasa rutas del usuario a `navigate`, arreglo = migrar a v7) y @capacitor/cli (`uuid` vía `xcode`, solo herramienta de compilación). |
| 8 | Baja | Protección de contraseñas filtradas (HaveIBeenPwned) apagada. | **Acción de Root** si el plan lo permite (es de plan Pro). |
| 9 | Info | Claves VAPID de ejemplo (no las de producción) en docs/NOTIFICATIONS.md. | **Corregido**: ahora son marcadores. |
| 10 | Info | El código de invitación de un grupo no vence ni se puede regenerar. | Mejora futura sugerida. |
| 11 | Info | Cualquier miembro puede borrar cualquier gasto compartido (editar solo el creador). | Decisión de producto; se deja igual. |
| 12 | Info | La clave del atajo viaja en la URL (GET). Puede quedar en registros; solo sirve para agregar a la bandeja. | Aceptado (documentado en `ingest`). |
| 13 | Info | `pg_net` instalado en el esquema `public` (aviso del linter). | Sin riesgo práctico; la extensión no se puede mover. |

## Acción de Root

1. **Pegar la migración 0038** en Supabase → SQL Editor
   (`pegar-en-supabase-0038.sql`). Solo quita permisos; se puede correr
   dos veces.
2. **Antes de publicar en tiendas** (ya estaba en docs/APP_NATIVA.md):
   crear la clave de subida privada (secrets `STEPUP_KEYSTORE*` en GitHub),
   poner en `assetlinks.json` solo la huella de Play App Signing y quitar la
   del keystore de pruebas.
3. **Rotar las claves de los atajos** que salieron en capturas: en Ajustes →
   Atajos, generar una clave nueva (la vieja deja de funcionar).
4. Si el plan de Supabase lo permite: Auth → Passwords → activar *Leaked
   password protection*.
