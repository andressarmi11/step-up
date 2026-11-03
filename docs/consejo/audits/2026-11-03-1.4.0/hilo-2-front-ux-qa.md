# Auditoría 1.4.0 · Hilo 2: Front, UX, accesibilidad y QA (mesas C, G y F)

> Solo lectura, 2026-11-03. Base: main en 1.4.0 (`40edbbf`). Alcance: lo nuevo de 1.0.3 a 1.4.0, regresión de flujos base y pendientes heredados (front/QA).
> Expertos: frontend, ui-ux-design, ux-research, mobile, content-copywriting, performance-scalability, testing-qa (friday-frontend).
> No se arregló nada. Capturas de verificación tomadas en local (390×844, claro y oscuro, reloj fijo 15-oct-2026).

## Qué se corrió en local

| Prueba | Resultado |
|---|---|
| `npm run typecheck` | Verde |
| ESLint de dashboard, budgets, settings/BankNotices, components/ui, onboarding | Verde |
| Vitest completo | 1.061/1.061 |
| e2e 72 (Puedes gastar hoy, Llegó tu pago, avisos), 71 (recarga conserva pestaña), 47 (tablet) | 6/6 |
| e2e de regresión de flujos base (03, 04, 05, 08, 12, 18, 19, 33, 40, 41, 48, 49, 54, 56, 58, 65, 66, 67, 69 ×2) en chromium + cloud-sync | 75/75 |
| e2e 10-initial-setup y 17-dictation, ×3 cada uno | 35/36: 1 fallo intermitente en 17 (ver F-1) |

**Regresión:** saldo y quincenas, día hábil, tarjetas y cuotas, presupuestos (Meta/Tope, rangos), bandeja, compartidas, monedas, viajes, bolsillos, respaldo y sync sin regresiones en los e2e de arriba. mobile-safari no se corrió (no hay WebKit en el contenedor).

## Resumen

| Severidad | Cantidad |
|---|---|
| Crítico | 0 |
| Alto | 3 |
| Medio | 8 |
| Bajo | 10 |

## Hallazgos

### Alto

**C-1 · Alto · "Llegó tu pago" se puede repartir dos veces desde dos equipos**
- Archivo: `src/features/dashboard/PaySplit.tsx:80-93` (`stepup.paySplit.done` en localStorage).
- Reproducir: repartir el salario en el iPhone (PWA); abrir la app Android dentro de los 3 días siguientes. La franja "Llegó tu pago" vuelve a salir para el mismo ingreso y "Repartir" crea un segundo juego de ahorros. Root usa los dos equipos.
- Arreglo: no ofrecer la franja si ya existe un ahorro "Reparto de tu pago" (o con un `sourcePayId`) ligado a ese ingreso, que sí sincroniza; o guardar los pagos atendidos en `db.meta` sincronizado. Comparte con la mesa A (finanzas) y D (sync).

**C-2 · Alto · Doble toque en "Repartir" crea los ahorros dos veces**
- Archivo: `src/features/dashboard/PaySplit.tsx:167-198` y botón `:285-296`.
- Reproducir: tocar "Repartir $X" dos veces seguidas (o con lag en un Android lento). `split()` es asíncrono, no hay estado `busy` y el botón sigue activo mientras guarda: el segundo toque vuelve a escribir todas las filas. El Deshacer del toast solo borra las del último.
- Arreglo: `const [busy, setBusy]` que desactive el botón desde el primer toque (mismo patrón que `BankNoticesSection`).

**G-1 · Alto (privacidad) · "Otro banco" acepta cualquier palabra, incluso una letra**
- Archivo: `src/features/settings/BankNoticesSection.tsx:47-48, 72-77, 95`; coincidencia en `android/.../BankNotificationService.java:59-60` (`contains`).
- Reproducir: Ajustes > Avisos del banco > Otro > escribir "a" (o "pago", "banco"). Cada pulsación se guarda en el servicio y, con el acceso dado, toda notificación que contenga esa letra (WhatsApp, correo…) se manda a la bandeja en la nube. Contradice el texto de privacidad ("solo envía… las que traen la palabra de tu banco").
- Arreglo: mínimo de 4 caracteres y no guardar mientras escribe (guardar al salir del campo o con botón); idealmente lista negra de palabras genéricas ("pago", "banco", "compra"). Pasar a la mesa E (seguridad).

### Medio

**C-3 · Medio · Textos dicen "quincena" a quien cobra una vez al mes**
- Archivo: `src/i18n/texts.ts:1879, 1880, 1888, 1895` (`today.note`, `today.shortNote`, `pay.ownedNone`, `pay.free`).
- Reproducir: Ajustes > Días de pago con un solo día; en Inicio la tarjeta dice "lo que falta pagar en la quincena" y la hoja "Libre para gastar en la quincena". El tour ya distingue (`tour.s1.bodyTwice`), estos no.
- Arreglo: variantes "en el mes"/"this month" elegidas con `payDays.length > 1`, como `home.carryNoteFortnight`/`carryNoteMonth`.

**C-4 · Medio · La hoja "Repartir" abre con el teclado encima**
- Archivo: `src/components/ui/useDialogo.ts:56-60` vía `Sheet`; primer foco = input "Cuánto ahorrar en …" (`PaySplit.tsx:248`).
- Reproducir: tocar la franja. Verificado en local: `document.activeElement` es el input. En Android el teclado sube y tapa "Lo que ya tiene dueño" y el "Libre para gastar", que es lo que la hoja quiere mostrar primero.
- Arreglo: llevar el foco al título (`h2 tabIndex=-1`) o al contenedor; el input recibe foco solo al tocarlo.

**C-5 · Medio · "Hoy mejor no gastar" en rojo el mismo día de pago, antes de que llegue el salario**
- Archivo: `src/domain/period/today.ts:47-52`, `TodayCard.tsx:12-29`.
- Reproducir: periodo nuevo sin el ingreso registrado aún (el SMS del salario llega en la tarde, o la persona no registra ingresos). Captura `sin-ingreso`: tarjeta roja "Hoy mejor no gastar" y barra llena. Para quien solo anota gastos sale así siempre.
- Arreglo: si el periodo no tiene ningún ingreso (ni recibido ni por recibir), ocultar la tarjeta o mostrar "Registra tu pago para calcularlo"; si hay ingreso por recibir, contarlo o decirlo ("Cuando llegue tu pago…"). Coordinar con mesa A.

**C-6 · Medio · Avisos de presupuesto: no dice que solo suenan con la app abierta, ni si las notificaciones están apagadas**
- Archivo: `src/features/budgets/BudgetsScreen.tsx:254-274`, `useBudgetAlerts.ts:123-129, 168`; texto `budgetAlert.note` (`texts.ts:1902`).
- Reproducir: notificaciones del navegador sin permiso (o recordatorios apagados en Android) y Presupuestos dice "Al 80 % y 100 %" como si funcionara. Un gasto que entra por SMS con la app cerrada no avisa hasta abrirla, y solo si fue editado en las últimas 6 h.
- Arreglo: bajo el selector, mostrar `NotificationsOffNotice` cuando no hay permiso; ajustar la nota: "Te avisamos al abrir la app cuando un tope llega a ese punto…".

**C-7 · Medio · "Ahora no" esconde el reparto para siempre**
- Archivo: `PaySplit.tsx:297-303` (`close(true)`).
- Reproducir: tocar "Ahora no"; no hay forma de volver a abrir "Repartir" para ese pago (ni en el detalle del ingreso ni en Mis ahorros).
- Arreglo: "Ahora no" que solo cierre por hoy (o hasta mañana), y "Ya no" para descartarlo; o un acceso "Repartir" en el detalle del ingreso.

**F-1 · Medio · e2e 17-dictation intermitente: el tour de bienvenida tapa el +**
- Archivo: `e2e/17-dictation.spec.ts:243-260`.
- Reproducir: `npx playwright test e2e/17-dictation.spec.ts --project=chromium --repeat-each=3`: 1 de 3 corridas falla esperando "Agregar movimiento"; el snapshot muestra Inicio con "Ejemplo" (tour) encima.
- Arreglo: en el fixture marcar `stepup.onboardingTourDone:<uid>` antes de cargar, o cerrar el tour en `abrirHoja()`.

**F-2 · Medio · Sin pruebas de Avisos del banco (Android)**
- Archivo: `BankNoticesSection.tsx`, `BankNotificationService.java`.
- No hay e2e (el plugin nativo no existe en web) ni test unitario de Java para `fold()`/coincidencia, ni test de `BankNoticesSection` con el plugin simulado. Se publicó sin verificar en un teléfono real (memoria 1.3.0).
- Arreglo: test de componente con `registerPlugin` simulado (encender, sin acceso, otro banco, palabra vacía) y un JUnit de la coincidencia.

**F-3 · Medio · Huecos de e2e en lo nuevo de 1.4.0**
- Archivo: `e2e/72-today-pay-budget-alerts.spec.ts`.
- Falta: reparto con bolsillos (varias filas, plantilla de la próxima vez, "Sin asignar"), ciclo mensual, modo "Solo al 100 %" y "Apagados", textos en inglés de las tres novedades, aviso nativo (`notifyNow`) y doble toque en "Repartir".
- Arreglo: añadir esos casos al spec 72 (local, sin CI extra hasta el PR de arreglos).

### Bajo

**C-8 · Bajo · Inicio más largo: la lista "Falta este mes" quedó debajo del pliegue**
- `DashboardScreen.tsx:691-695`. Con tarjeta de hoy + franja de pago + franja de confirmar, la lista empieza a ~770 px en un iPhone 13 (captura `inicio-light`). Propuesta: mostrar solo una franja a la vez (confirmar tiene prioridad) o meter "Llegó tu pago" dentro de la tarjeta de hoy.

**C-9 · Bajo · "Faltan 9 días" en el hero y división entre 10 en la tarjeta**
- `today.ts:46` (`daysLeft + 1`) frente a `period.daysLeft`. Mismo dato contado distinto en la misma pantalla. Propuesta: nota "Para hoy y los próximos 9 días" o alinear el conteo.

**C-10 · Bajo · Monto de la tarjeta de hoy sigue verde cuando ya te pasaste**
- `TodayCard.tsx:27`: el color del monto depende solo de `short`; con gasto > cupo la barra es roja y el monto verde. Propuesta: usar `tone` también en el monto.

**C-11 · Bajo · Subtítulo de Avisos del banco habla de atajos**
- `ShortcutsScreen.tsx:24` usa `set.shortcutsIntro` ("Manda movimientos sin abrir la app. Llegan acá…"); en Android no hay "acá": llegan a la bandeja. Propuesta: texto propio `bankNotices.intro`.

**C-12 · Bajo · Avisos del banco en blanco sin sesión o si falla el plugin**
- `BankNoticesSection.tsx:27-29, 45`: `status()` sin `catch` y `return null` sin `uid`. Usuario sin nube ve la pantalla vacía. Propuesta: mensaje "Inicia sesión para usar los avisos del banco" y `catch` con error visible.

**C-13 · Bajo · Deshacer del reparto no restaura la plantilla**
- `PaySplit.tsx:192-196`: tras Deshacer, la próxima vez sugiere los montos deshechos. Propuesta: guardar la plantilla anterior y devolverla en el Deshacer.

**C-14 · Bajo · Inglés "is at 80 %" con espacio**
- `texts.ts` EN `budgetAlert.nearTitle`, `optAll`, `optFull`: en inglés va "80%". Propuesta: quitar el espacio solo en EN.

**G-2 · Bajo · Barra de "Hoy llevas" sin texto para lector de pantalla**
- `TodayCard.tsx:39-45`: `role="meter"` con tope 100 y sin `aria-valuetext`; pasado el cupo lee "100 %". Propuesta: `aria-valuetext="$40.000 de $100.000"`.

**G-3 · Bajo · Toques de 40 px en Avisos del banco**
- `BankNoticesSection.tsx:119, 124`: select y botones `minHeight: 40` (< 44). Propuesta: 44.

**G-4 · Bajo (rendimiento) · Bundle principal de 1,15 MB (344 KB gzip) y otra suscripción a todos los movimientos**
- `dist/assets/index-*.js`; `useBudgetAlerts.ts:154` monta un segundo `db.transactions.toArray()` en `AppLayout` que recalcula columnas de presupuesto en cada cambio. Hoy no se nota; con miles de filas sí. Propuesta: salir temprano si no hay presupuestos antes de leer movimientos y `manualChunks` para Supabase/charts.

## Esqueletos y círculo de sincronización (1.1.0 / 1.2.0)

Sin hallazgos nuevos. `SkeletonArea` tiene `role="status"` y `aria-busy`, la luz se apaga con "reducir movimiento", el círculo de arriba tiene `aria-label` y el e2e 66/71 pasa (sin parpadeo del onboarding, la pestaña se conserva). Logo en tarjetas (1.0.3) y alarmas inexactas (1.0.4) bien.

## Pendientes heredados (solo estado, lado front/QA)

| Pendiente | Estado |
|---|---|
| A3 (tarjeta paga el mismo mes) | Sin cambios, decisión de Root |
| D-10 (restringir key de Firebase) | Sin cambios visibles en el repo, de Root |
| H-3 (dirección y teléfono legal) | Sin cambios, decisión de Root |
| Data safety | `docs/DATA_SAFETY.md` **no menciona** el acceso a notificaciones de 1.3.0 (`BIND_NOTIFICATION_LISTENER_SERVICE`) ni el contenido de avisos bancarios que se envía. Para la mesa H |
| Redespliegue de send-reminders | No verificable en solo lectura de front; mesa D |
| C-1 de la auditoría total ("Te queda") | Se mantiene por decisión de PM/PO |

## Para PM y PO

Propuesta de prioridad: C-1, C-2 y G-1 en el PR de arreglos 1.4.1 (dinero duplicado y privacidad). C-3 a C-7 y F-1 a F-3 en el mismo PR si cabe. Los Bajo, a la lista de pendientes.
