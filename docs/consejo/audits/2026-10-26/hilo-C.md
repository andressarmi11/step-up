# Auditoría de flujos, hilo C: SMS, notificaciones y app nativa

Fecha: 2026-10-26 · main en 1.3.1 (a70ffaf) · Solo lectura: sin código, sin PR, Supabase solo `select`.

Método: grafo + docs (BANDEJA, NOTIFICATIONS, APP_NATIVA), lectura de `supabase/functions/ingest`, `send-reminders`, `src/features/inbox`, `src/domain/nlp`, `src/lib/nativeNotifications.ts`, `android/`. El parser se probó (con `tsx`, sin tocar el repo) contra los 143 SMS reales que hay en `inbox` en producción. Los nombres y cuentas de los SMS no se copian aquí.

## Resumen

| Gravedad | Cuántos |
|---|---|
| Crítico (dinero o datos mal) | 1 |
| Alto (flujo roto) | 2 |
| Medio (caso límite) | 7 |
| Bajo (texto/UX) | 5 |

Lo que está sano: el cron `send-reminders-every-10-min` respondió 200 en las 37 corridas que guarda `net._http_response` (últimas ~6 h) y no hay recordatorios en `failed`; 211 están programados (162 a las 14:00, 49 a las 09:00), ninguno huérfano. El reclamo `scheduled → sent` evita dobles envíos. Los SMS que no son movimiento (publicidad, códigos, compra rechazada) se descartan bien.

---

## Flujo 3: ingesta SMS → bandeja → confirmar/descartar

### C1. La fecha del movimiento es el día en que se revisa, no la del SMS — **Crítico**
- **Cómo se reproduce:** llega "Compraste $19.400,00 en … el 16/10"; se confirma el 19/10. El movimiento queda con fecha 19/10. Si llega el 24 y se confirma el 25 (o el 9 y se confirma el 10), cae en el ciclo de pago siguiente: Inicio, saldo disponible y Análisis lo cuentan en el mes equivocado.
- **Evidencia:** `useInboxReview.ts:62` parsea cada entrada con `today = todayISO()` (el día de la revisión), no con `created_at`. `parse.ts:110-171` (`findDate`) no reconoce "el 16/10" (solo "dd/mm/aaaa"), así que devuelve `today`. Probado: "…el 15/10" con hoy 02/11 → fecha 2026-11-02. En producción, cruzando entradas `done` con su movimiento por monto: $1.660.000 llegó el 15/10 y quedó con fecha 19/10; $19.400 llegó el 16/10 → 19/10; varias transferencias del 18/10 → 25/10 (el 25 es el día de corte).
- **Caso extra:** un SMS cortado en "…el 11" se lee como el 11 del mes en curso; si ya pasó el cambio de mes queda en el futuro y se guarda como **pendiente** (con recordatorio) en vez de pagado.
- **Arreglo propuesto:** en la bandeja, usar como "hoy" la fecha de llegada (`created_at` en hora de Colombia) y leer "el dd/mm" de los SMS de banco (año = el de llegada; si queda en el futuro, año anterior). Tests con los SMS reales anonimizados.
- **Versión:** parche.

### C2. Las compras en dólares ya no llegan a la bandeja — **Alto**
- **Cómo se reproduce:** llega "Bancolombia: Compraste USD29,00 en SENTRY con tu T.Cred *6648, el 17/10". Ingest responde `{ignored:true}` y no queda nada.
- **Evidencia:** `bankSms.ts:101` solo busca el monto tras `$` o `COP`; con "USD12,00" `parseBankSms` da `null` y `cutAtMovementVerb` da `false`, así que `smsIsMovement` es `false` y `ingest/index.ts:206` lo bota. Probado con los 3 SMS USD reales (GitHub, Sentry, Railway): los tres dan DROP. Llegaron antes del filtro de SMS (19/10); desde entonces no ha entrado ninguno, y Root tiene cobros USD mensuales los días 10 y 17 (los próximos, 10/11 y 17/11, se perderían).
- **Además:** aunque entrara, la moneda no se detecta (`parse.ts` busca "usd" como palabra; "usd12" no casa): saldría "Gasto de $ 12" en COP.
- **Arreglo propuesto:** aceptar `USD`/`US$`/`EUR` antes del monto en `parseBankSms` y devolver la moneda, para que la revisión proponga USD con la tasa del día.
- **Versión:** parche.

### C3. "Descartar siempre" sobre un concepto genérico descarta todo lo de ese tipo — **Alto**
- **Cómo se reproduce:** en la bandeja, una transferencia sin nombre sale con concepto "Transferencia". Si se toca "Descartar siempre", desde ahí **toda** transferencia que llegue se descarta sola, sin aviso. Lo mismo con "Retiro", "Pago QR", "Consignación", "Ingreso".
- **Evidencia:** `useInboxReview.ts:297` `merchantOf` = concepto normalizado; el efecto de `:78-85` cierra como `discarded` cualquier entrada con ese concepto. En los SMS reales, ~40 % salen con concepto "Transferencia". En producción nadie lo ha usado todavía (`settings.ignored_merchants` vacío para todos), así que no hay daño aún.
- **Arreglo propuesto:** no ofrecer "Descartar siempre" cuando el concepto es uno de los genéricos del parser (o recordar comercio + tipo + cuenta destino).
- **Versión:** parche.

### C4. SMS duplicados entran dos veces — **Medio**
- **Cómo se reproduce:** el Atajo manda el mismo SMS dos veces (automatización repetida o reintento). Quedan dos entradas iguales en la bandeja y, si se confirman las dos, gasto doble.
- **Evidencia:** `ingest/index.ts:227` inserta sin buscar duplicados. Producción: texto idéntico con 1-3 min de diferencia el 21/10 (Rappi $44.000) y el 22/10 (Uber $6.909); Root descartó a mano una de cada par. También 4 pares el 13/10 (pruebas de $1).
- **Arreglo propuesto:** en ingest, si el mismo usuario recibió el mismo texto hace menos de ~10 min, responder 200 `{duplicate:true}` sin insertar ni notificar. No más largo: dos viajes iguales el mismo día dan el mismo SMS.
- **Versión:** parche.

### C5. El pago de la tarjeta de crédito se propone como gasto — **Medio**
- **Cómo se reproduce:** "Pagaste $22,000 en la tarjeta de credito *3195 desde la cuenta *4149" → gasto de $22.000 con concepto "3195 desde cuenta 4149 14 10". Si se confirma, se cuenta dos veces (las compras con la tarjeta ya se anotaron).
- **Evidencia:** probado con los 2 SMS reales (14/10 y 17/10, $4.000.000); Root descartó ambos a mano.
- **Arreglo propuesto:** reconocer "pagaste … en la tarjeta de credito *NNNN" y proponerlo como pago de tarjeta (o descartarlo en ingest como hoy los avisos), con concepto "Pago tarjeta *NNNN".
- **Versión:** parche.

### C6. El SMS de ingreso cortado ("…recibiste una transferencia") se bota — **Medio**
- **Evidencia:** `cutAtMovementVerb` (`bankSms.ts:142`) solo acepta el texto si termina justo en el verbo; "recibiste una transferencia" termina en "transferencia" → DROP (probado con el SMS real del 15/10). El parser sí tiene el concepto "Transferencia recibida" para este caso (`parse.ts:221`), o sea que la intención era guardarlo.
- **Arreglo propuesto:** aceptar también "recibiste una transferencia" al final.
- **Versión:** parche.

### C7. Plantilla "Compra por $X en COMERCIO dd/mm/aaaa hh:mm" se bota — **Medio** (por confirmar)
- **Evidencia:** no tiene ninguno de los verbos de `OUT` → DROP. Llegó 2 veces el 13/10 (antes del filtro) y Root la descartó; no sé si es una compra real o una prueba.
- **Arreglo propuesto:** si Root confirma que es real, añadir "compra por" a los verbos de salida.
- **Versión:** parche.

### C8. Conceptos pobres en dos plantillas — **Bajo**
- "transferiste $X a la llave NNN desde tu cuenta … a NOMBRE" → "Transferencia" (el nombre se pierde: `counterpart` solo mira la primera "a").
- "Pagaste $X a TU COMPRA SAS desde tu producto…" → "Tu compra sas desde tu producto 4149 dudas" (se rechaza el nombre por empezar con "tu").
- **Versión:** parche.

### C9. Una clave de Atajo quedó guardada como texto en la bandeja — **Bajo** (informativo)
- 2 entradas del 13/10 con texto `mf_793e…` (el Atajo mandó la clave como mensaje). Están descartadas y las claves se rotaron el 26/10, así que no hay riesgo; solo conviene borrarlas en una limpieza futura.

## Flujo 8: recordatorios y notificaciones

### C10. Ingest notifica entradas que la app va a descartar sola — **Medio**
- **Evidencia:** los comercios de "Descartar siempre" viven solo en el cliente (`useInboxReview.ts:78`); ingest (`index.ts:236`) no los mira, así que el teléfono suena con "Gasto de $X en Y · 1 por revisar" y al abrir no hay nada, y el contador "n por revisar" incluye esas entradas.
- **Arreglo propuesto:** que ingest lea `settings.ignored_merchants` y marque la entrada `discarded` sin notificar (mismo `merchantOf`, bundleado como `pushText`).
- **Versión:** parche.

### C11. El recordatorio del servidor siempre va en español y con "$" de pesos — **Bajo**
- **Evidencia:** `send-reminders/policy.ts:100-108` arma "Recuerda: … — $…" en español fijo con `es-CO`; ingest sí usa `push_subscriptions.language`. La app nativa sí traduce (`nativeNotifications.ts:80`), pero también fuerza "$" y `es-CO` aunque la moneda principal sea MXN o EUR (hay un usuario con MXN).
- **Arreglo propuesto:** usar `language` de la suscripción y `formatMoney(amount, settings.currency)`.
- **Versión:** parche.

### C12. Las filas compartidas "X te debe" generan recordatorio — **Bajo**
- 3 recordatorios programados son de filas "… te debe" (ingresos pendientes de Compartidas): llegaría "Recuerda: Muxi Org te debe — $50.754". Decidir si se quiere; si no, saltarlas en `maybeScheduleReminder`/reconciliación.

## Flujo 11: app nativa (Capacitor) y despliegue

### C13. En la app nativa los recordatorios solo se reprograman tras una sincronización exitosa — **Medio**
- **Cómo se reproduce:** sin red, anotar un gasto pendiente para mañana: no se programa la notificación local hasta que vuelva la red y sincronice. Al revés, marcarlo pagado sin red: la notificación sale igual.
- **Evidencia:** `scheduleLocalReminders` solo se llama al arrancar (`main.tsx:23`) y al final de `syncBidirectional` (`syncService.ts:507`), que no llega ahí si la sincronización falla. La notificación local justamente no necesita red.
- **Arreglo propuesto:** llamarla también después de `maybeScheduleReminder` y al cambiar el estado de un movimiento (con un pequeño debounce).
- **Versión:** parche.

### C14. `versionCode` de Android baja si se reinicia la versión — **Medio** (antes de tiendas)
- **Evidencia:** `android/app/build.gradle:17` `versionCode = mayor*10000 + menor*100 + parche`. Ya se reinició la versión dos veces (1.8.0 → 1.1.0). Con un reinicio así, el APK nuevo tiene `versionCode` menor: Android responde "App no instalada" al actualizar y Google Play lo rechaza. Además un parche ≥ 100 pisa al menor.
- **Arreglo propuesto:** no volver a reiniciar versiones, o tomar `versionCode` del número de corrida del workflow (`GITHUB_RUN_NUMBER`) o de un contador propio.
- **Versión:** parche (solo build).

### C15. Alarmas no exactas en Android 14+ — **Bajo** (sin probar en teléfono)
- El plugin declara `SCHEDULE_EXACT_ALARM`, pero en Android 14 viene negado por defecto en instalaciones nuevas y el plugin cae a alarmas inexactas: el recordatorio puede llegar bastante tarde con el teléfono en reposo. La app no consulta ni pide ese permiso.
- **Arreglo propuesto:** en Ajustes de notificaciones nativas, revisar `checkExactNotificationSetting` y ofrecer `changeExactNotificationSetting`.

### C16. La app nativa no tiene aviso de versión nueva ni push del servidor — **Bajo** (conocido)
- El APK lleva su propio build y no avisa cuando hay uno más nuevo; un cambio incompatible del backend lo rompería sin aviso. Y como no hay push nativo (FCM/APNs), las notificaciones de los Atajos no llegan a la app nativa (ya está en pendientes de `docs/APP_NATIVA.md`). Tocar una notificación local tampoco abre nada concreto.
- Nota: el APK público de `/descargas` está firmado con la llave de pruebas que está en el repo (pendiente ya anotado por la auditoría de seguridad).

---

## Qué arreglaría primero
1. **C1** (fecha del SMS): es dinero en el mes equivocado y pasa todos los días.
2. **C2** (USD) antes del 10/11, cuando llega el próximo cobro de GitHub.
3. **C3** y **C4** (descartar siempre y duplicados): baratos y evitan perder o duplicar movimientos.
4. C5, C6, C10, C13 en un segundo parche; el resto cuando toque.

Todo es parche. Nada se tocó: sin código, sin PR, solo `select` en Supabase.
