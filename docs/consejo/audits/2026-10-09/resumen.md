# Auditoría de Step Up — resumen (2026-10-09)

Plan: [plan.md](plan.md). Versión al empezar: 1.17.3. Versión al terminar: 1.17.8.

## Lo que pediste primero: eliminar movimientos

**Causa:** al seleccionar varios y confirmar "Sí, eliminar", las filas que vienen de una
cuenta compartida (p. ej. "Reembolso · Test") se saltaban en silencio, porque se eliminan
desde la cuenta compartida. El aviso prometía borrarlas y no pasaba nada. Lo confirmé en los
registros de Supabase (ningún borrado salió en esas horas) y los permisos (RLS) de
`transactions`/`deletions` están bien.

**Arreglo (PR #62, 1.17.4):** el aviso cuenta y lista solo lo que de verdad se elimina, dice
cuántas compartidas se quedan y dónde se borran, y si todas son compartidas solo ofrece
"Cerrar".

## Cómo se revisó

- Pruebas: typecheck, lint, 797 pruebas unitarias y la suite e2e completa (chromium, aislamiento
  y nube, 181+ escenarios) en local, más CI en cada PR. Se agregaron e2e nuevas para cada arreglo.
- Revisiones en paralelo: textos ES/EN, backend y seguridad (migraciones, RLS, Edge Functions,
  secretos en el historial), y errores de front (acciones que no hacen lo que dicen).
- Supabase: asesores de seguridad y rendimiento, políticas RLS y registros.
- Dependencias: `npm audit`.

## Arreglos fusionados

| PR | Versión | Qué estaba roto |
|---|---|---|
| #62 | 1.17.4 | Eliminar varios no borraba filas de cuentas compartidas y no lo decía. |
| #63 | 1.17.5 | Editar una cuota la sacaba de su plan (perdía "cuota N de M", quedaba huérfana al borrar el plan, dejaba de ocupar cupo); lo que llegó por la bandeja perdía su origen. "Duplicar" en un recurrente no hacía nada y en una cuota metía otra cuota igual en el plan. |
| #64 | 1.17.6 | Textos: español fijo en inglés ("Sincronizando…", "Reintentar", "Recargar", monedas), meses en minúscula en inglés, plurales rotos ("1 personas", "3 pendiente", "1 items", "1 meses", "1 anotados", "about 0 times a month"), redacción en inglés (Insights→Analytics, Concept→Description, "was due"). |
| #65 | 1.17.7 | Al cerrar sesión el teléfono seguía recibiendo los recordatorios y SMS de esa cuenta. Restaurar un respaldo o exportar que fallaba no decía nada. |
| #66 | 1.17.8 | El sitio no enviaba cabeceras de seguridad básicas (nosniff, no dejarse incrustar en otra página, referrer, permisos). |

## Decisiones que tomé (PO/PM)

- Las filas compartidas se siguen borrando solo desde la cuenta compartida (así está diseñado);
  arreglé el aviso, no el comportamiento.
- Duplicar crea un movimiento suelto, no otra ocurrencia del recurrente ni otra cuota.
- Al cerrar sesión, este dispositivo deja de recibir notificaciones de esa cuenta. Si además se
  borra el teléfono, también se cancela la suscripción del navegador. Si vuelves a entrar en tu
  propio teléfono, las notificaciones se reactivan al abrir Ajustes > Recordatorios.
- No puse una política CSP completa: puede romper Turnstile o Supabase si no se prueba contra el
  sitio real. Solo cabeceras que no cambian nada visible.
- No toqué la base de producción: los cambios de esquema quedan para tu OK (abajo).

## Pendiente para ti

1. **Cambio de base de datos (necesita tu OK).** Una migración `0026` que:
   - Hace que el id de movimientos y recordatorios sea único por usuario. Hoy otro miembro de una
     cuenta compartida podría, a propósito, bloquear la sincronización de otro creando una fila con
     el mismo id. No borra ni cambia datos.
   - Evita que dos pagos simultáneos en una cuenta compartida (doble toque) dejen la deuda al revés.
   - Quita permisos de escritura sobrantes en las tablas compartidas y arregla dos avisos del
     asesor de Supabase (`touch_synced_at`, `rls_auto_enable`).
2. **Clave VAPID:** en el historial del repo (commit `530f83c`, docs/NOTIFICATIONS.md) quedó una
   clave privada de notificaciones. Producción usa otra clave pública, así que probablemente no es
   la activa; confirma en Supabase > Edge Functions > Secrets que `VAPID_PRIVATE_KEY` no es esa.
3. **Protección de contraseñas filtradas** está apagada en la configuración de Auth de Supabase
   (puede requerir plan Pro).
4. **Restaurar respaldo con la nube activa:** lo restaurado puede volver a mezclarse con lo que hay
   en la nube en la siguiente sincronización (las categorías nuevas reaparecen). Arreglarlo
   implica que restaurar también borre en la nube lo que no está en el respaldo. Es una decisión
   de producto: ¿restaurar debe reemplazar también la nube?
5. **Borrar un gasto compartido cuando alguien ya salió de la cuenta** deja una deuda con alguien
   que ya no ve la cuenta. ¿Prefieres bloquear ese borrado?
6. **Recordatorios:** un usuario malicioso podría crear miles de recordatorios y retrasar los de
   todos (el envío toma los 500 más viejos cada 10 min). Con usuarios reales conviene un tope por
   usuario en `send-reminders` (requiere redesplegar la función).
7. **Dependencias:** `react-router-dom` 6 tiene avisos de seguridad que solo se arreglan en la v7
   (cambio mayor). Revisé que la app no navega a rutas que escribe el usuario, así que hoy no
   aplican. `source-map-js` y `serialize-javascript` solo se usan al compilar.
8. **Ingest (SMS):** un cuerpo JSON raro devuelve error 500 en vez de 400. Sin impacto para ti;
   se arregla la próxima vez que se despliegue la función.

## Costos

- Sin desperdicio claro: cada sincronización hace ~12 consultas pequeñas y el cron de
  recordatorios corre cada 10 min. Los índices "sin uso" que marca Supabase son normales con tan
  pocos datos; no los borré.
