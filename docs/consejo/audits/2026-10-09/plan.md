# Auditoría general de Step Up (web y móvil, ES/EN) — plan

Fecha: 2026-10-09 · Versión de partida: 1.17.3 · Pedido de Root en el hilo "eliminar movimientos".

## Reglas de la auditoría (PO/PM)

- No se cambia ninguna funcionalidad ni comportamiento: solo se arregla lo que está roto
  (errores, textos mal traducidos, fallos de seguridad, cosas que prometen algo y no lo hacen).
- Cada arreglo va en su propio PR a `main`, con su subida de versión (parche) y entrada en
  `CHANGELOG.md`, grafo actualizado, y se fusiona con CI verde.
- Base de datos de producción: solo migraciones de esquema que arreglen un fallo, por el
  conector de Supabase. Nunca se borran ni cambian datos de usuarios.
- Nada de clases CSS con "ad-"/"ads"/"advert".
- Lo que sea decisión de producto (no un error) se anota para Root en el resumen, no se cambia.

## Fase 0 — Fallo reportado: eliminar movimientos

- Reproducir en móvil (390px) y escritorio (1440px), local y con sincronización.
- Revisar RLS de `transactions`/`deletions` y logs de Supabase (DELETE y tombstones).
- Resultado: PR #62 (1.17.4). Causa: las filas de cuentas compartidas se saltaban en silencio
  tras "Sí, eliminar".

## Fase 1 — Calidad base (automático)

1. `typecheck`, `typecheck:e2e`, `lint`, `test` (Vitest) y e2e (chromium, isolation, cloud-sync).
2. Warnings de lint y de build que indiquen fallos reales (dependencias de hooks, chunks).
3. Tests inestables o dependientes de fecha/zona horaria (p. ej. `fxRates.test.ts` en el Mac).

## Fase 2 — Escenarios funcionales (e2e y revisión de código)

Para cada flujo, móvil y escritorio, español e inglés:

| Área | Escenarios |
|---|---|
| Movimientos | crear, editar, duplicar, eliminar uno, eliminar varios, marcar pagado, filtros, búsqueda, exportar xlsx, calendario, cuotas, recurrentes |
| Inicio | periodo actual, "Ahora", Te queda, Falta recibir, tarjetas |
| Análisis | Quincena/Mes/Trimestre/Año, presupuestos, escritorio ≥1100px |
| Ajustes | perfil, categorías, tarjetas, presupuestos, recurrentes, recordatorios, atajos iOS, nube, borrar cuenta, idioma, tema |
| Bandeja | SMS/dictado, revisar uno a uno, aprobar/descartar |
| Compartidas | crear, invitar por link, gasto dividido, monedas, repetir, saldar, salir, eliminar gasto |
| Ayúdame a ahorrar | plan, recortes, fechas de inicio |
| Sesión y sync | login, sesión sin red, dos dispositivos, tombstones, cerrar sesión |

Cada acción destructiva o de confirmación se revisa con la pregunta "¿hace lo que dice el botón?".

## Fase 3 — i18n

- Claves que existen en ES y faltan en EN (y al revés); textos en español sueltos en
  componentes (cadenas fijas fuera de `texts.ts`); plurales y placeholders `{n}` sin rellenar.
- e2e 27/48 ("no Spanish in English") como red de seguridad; ampliar si se encuentra un hueco.

## Fase 4 — Backend, seguridad e infraestructura

- Supabase advisors (seguridad y rendimiento), RLS de todas las tablas, funciones
  `security definer` con `search_path` fijo, RPCs de compartidas validando membresía.
- Edge Functions (`ingest`, `send-reminders`, `fx-rates`): validación de entrada, claves, CORS,
  errores; `pushText.gen.js` al día con `pushText.ts`.
- Cron jobs y limpieza (`cleanup-expired`, `fx-rates-daily`, `send-reminders-every-10-min`).
- Cloudflare Worker (`wrangler.jsonc`), cabeceras de seguridad, service worker/PWA.
- `npm audit` de dependencias de producción.
- Secretos en el repo (claves o tokens comprometidos).

## Fase 5 — Costos

- Llamadas a Supabase por ciclo de sync (cuántas peticiones hace cada apertura/visibilidad),
  frecuencia del cron de recordatorios, tamaño del bundle. Solo se corrige lo que sea un
  desperdicio claro sin cambiar comportamiento; el resto va como recomendación.

## Fase 6 — UI/UX y accesibilidad

- Contraste, tamaños táctiles, foco en modales, etiquetas aria en ES/EN, estados vacíos y de
  error, iPhone 390px y escritorio 1440px.

## Fase 7 — Consejo de sabios

- Revisión cruzada con los expertos de `docs/consejo/` relevantes (security, testing-qa,
  ui-ux-design, costos-optimizacion, product-strategy, risk-analyst al final), salida en
  `docs/consejo/audits/2026-10-09/`.

## Entregables

- PRs pequeños, uno por arreglo, cada uno con su versión.
- `/mnt/project-files/auditoria/resumen.md`: hallazgos, arreglos, decisiones y pendientes para Root.
