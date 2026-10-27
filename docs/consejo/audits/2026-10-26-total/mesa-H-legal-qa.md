# Mesa H+F — Legal y QA (auditoría total, solo lectura)

Fecha: 2026-10-26 · Revisado sobre `origin/main` = `46fe6d1`, versión **1.0.4** (no 1.0.3: #147 entró mientras se auditaba).
Expertos: `legal`, `risk-analyst`, `testing-qa` (docs/consejo). No es asesoría legal; lo marcado ⚖️ va a abogado.
Gravedad: P0 bloquea · P1 seria · P2 importante · P3 menor.

## Resumen

Los textos de 1.6.0/1.6.1 están bien en lo grande (18+, encargados, Ley 1581, plazos, borrado, sin ubicación),
pero el código siguió creciendo el mismo día y los textos se quedaron atrás en **viajes**, **cuentas para recibir
pagos**, **dictado por voz** y **exportación**. Para tiendas falta completar el manifiesto de Apple y dejar escrito
el formulario Data safety. En QA, viajes / wallet / monedas extra tienen solo el camino feliz, y hay tests que
fallan ciertos días (el próximo: **31 de octubre**).

---

## Legal (H)

| Id | Grav. | Hallazgo | Dónde | Arreglo propuesto |
|---|---|---|---|---|
| H-1 | P1 | **La exportación no trae los viajes.** El texto promete "exportar todos tus datos" (y lo usa como derecho de acceso/portabilidad), pero `exportAll()` no incluye la tabla `trips` (sí `tripId` en cada gasto). Restaurar deja gastos apuntando a un viaje que no existe. | `src/data/local/localRepository.ts:174-192`, `src/data/backup/schema.ts:262-277`; texto en `documents.ts:102`, `:189` | Añadir `trips` al backup (schemaVersion 3, `default([])`) y al reemplazo en la nube (`replaceCloud.ts`). Mientras no esté, no decir "todos". |
| H-2 | P1 | **Dictado por voz no aparece en la privacidad.** `NewMovementSheet` y `QuickEntrySheet` usan la Web Speech API: en Chrome el audio va a Google y en Safari a Apple. El texto dice que no se envían datos a nadie más. | `src/lib/speech.ts:1-45`; falta en `documents.ts:138` y lista de encargados `:153-166` | Añadir: "Si usas el dictado, tu voz la procesa el servicio de voz de tu navegador o teléfono (Google o Apple)". Cambio material → ver H-9. |
| H-3 | P1 ⚖️ | **Responsable incompleto según Decreto 1377 art. 13**: pide nombre, domicilio, **dirección, correo y teléfono**. 1.6.1 dejó solo ciudad y correo. | `documents.ts:72`, `:122` | Poner dirección y teléfono (o crear SAS / apartado) o que un abogado confirme que basta el correo. |
| H-4 | P2 | **"Qué datos se tratan" no lista**: viajes (nombre, fechas, presupuesto, bolsillo que lo paga), monedas extra, red y color de las tarjetas, nombre de perfil, ni las **cuentas para recibir pagos** (banco, número/llave, IBAN/SWIFT, PayPal/Wise, hasta 5) que solo se mencionan en Compartidas. | `documents.ts:130-131` (ES) y su par EN `:485-486`; datos en `schema.ts:48,52-64,113-116,152`, migr. 0036/0043/0044/0045 | Añadir viñetas: viajes; "datos para recibir pagos (banco, tipo y número de cuenta o llave, IBAN/SWIFT)"; red/color de la tarjeta; nombre que muestras. |
| H-5 | P2 | **"Qué se borra" no nombra viajes** (sí se borran: `trips` → `on delete cascade`). **"Qué queda"** dice "sin tu correo", pero queda tu `display_name` (por defecto la parte del correo antes de la @) en `shared_members`. | `documents.ts:400`, `:407`; `0040_delete_account_shared.sql:24`; `0022_shared_accounts.sql:287` | Añadir "viajes" y "queda el nombre con el que aparecías". Opcional: en `delete_account` cambiar `display_name` a "Ex miembro". |
| H-6 | P2 | **Turnstile**: el texto dice que se usa al iniciar sesión, cambiar contraseña y eliminar cuenta; también se usa al **crear cuenta y recuperar contraseña**. | `documents.ts:157`; `SignInScreen.tsx` | Decir "al crear la cuenta, iniciar sesión, recuperar o cambiar la contraseña y eliminar la cuenta". |
| H-7 | P2 ⚖️ | **Encargados sin contrato de transmisión.** Decreto 1377 art. 25: con encargados hace falta contrato (DPA). No hay constancia de haber aceptado los DPA de Supabase, Cloudflare y Google. La región `us-west-2` del texto no se pudo verificar sin tocar producción. | `documents.ts:155-163` | Aceptar los DPA en cada consola y guardarlos en `/mnt/project-files/legal/`; confirmar la región en Supabase. |
| H-8 | P3 | **Prueba de autorización manipulable**: la política de inserción deja que el cliente mande su propio `accepted_at`; y `hasConsented` deja pasar si la consulta falla. | `0042_consents.sql:20,32-33`; `consent.ts:45` | Trigger `before insert` que fuerce `accepted_at = now()`. El "deja pasar" es una decisión de producto aceptable; documentarla. |
| H-9 | P2 | **La versión del consentimiento es una fecha.** `UPDATED = '2026-10-26'` es a la vez la versión que se acepta. Todo lo de hoy ya tiene esa fecha, así que **un cambio material hoy no volvería a pedir aceptación**. | `documents.ts:37`; `consent.ts:22,43-44`; test `e2e/45-login-redesign.spec.ts:133` (exige `^\d{4}-\d{2}-\d{2}$`) | Separar `CONSENT_VERSION` (p. ej. `2026-10-26.2`) de la fecha mostrada, o subir `UPDATED` al día siguiente. Ajustar la regex del e2e. |
| H-10 | P3 ⚖️ | Al borrar la cuenta se borra también la prueba de la autorización (cascade). Si llega un reclamo después, no hay prueba. | `0042_consents.sql:15` | Consultar si conservar 1 fila anonimizada (hash del correo + versión + fecha) por un plazo corto. |

**¿Hay que subir UPDATED?** Sí, cuando entren H-2 (dictado: un tercero que recibe la voz) y H-4 (cuentas
bancarias para recibir pagos como dato tratado): son cambios materiales del aviso. H-1, H-5 y H-6 son
aclaraciones y no exigen nueva aceptación. Como hoy ya es 2026-10-26, hay que arreglar antes H-9 (o publicar mañana),
si no, nadie vuelve a aceptar.

### Lo que sí cumple (verificado en código)
- 18+: casilla separada, no premarcada; `consents` con versión, fecha, plataforma y versión de app; trigger en el registro; ConsentGate para cuentas viejas (`0042`, `consent.ts`, e2e 45 y 68).
- Borrado: `delete_account` (0040) sale de cada compartida (o falla con deudas), borra el correo de ellas y borra `auth.users`; **todas** las tablas del usuario cuelgan con `on delete cascade` (settings con cuentas de pago, transacciones, inbox, tokens, push, bolsillos, movimientos, planes, viajes, consents, deletions). En el teléfono, `clearLocalDevice()` (`DeleteAccountScreen.tsx:76-82`). Coincide con el texto salvo H-5.
- Bandeja SMS/Atajos 15 días, FCM solo Android y solo para avisos de movimientos (los recordatorios no van por FCM, `send-reminders/index.ts:201`), Web Push cifrado, ExchangeRate-API, Step up AI sin red (único `fetch` de la app: tasas y atajos; CSP solo permite Supabase, er-api y Cloudflare).
- Derechos y plazos Ley 1581 (10+5 / 15+8 días hábiles, 5 días para completar), SIC, transferencia a EE. UU., vigencia, ley aplicable.
- Página pública `/legal/eliminar-cuenta`, fuera de AuthGate (`router.tsx:115-126`).
- Sin ubicación ni permisos extra en el manifest propio; `allowBackup=false`.

---

## Tiendas (H, continúa)

| Id | Grav. | Hallazgo | Dónde | Arreglo propuesto |
|---|---|---|---|---|
| H-11 | P1 | **PrivacyInfo.xcprivacy incompleto.** Declara correo, "otra info financiera" e ID de usuario. Faltan: **Payment Info** (número de cuenta / llave / IBAN para recibir pagos), **Emails or Text Messages** (texto del SMS bancario que manda el atajo de iOS), **Other User Content** (conceptos, nombres de viajes) y Name (nombre que muestras). Las etiquetas de App Store Connect deben coincidir. | `ios/App/App/PrivacyInfo.xcprivacy:11-48` | Añadir `NSPrivacyCollectedDataTypePaymentInfo`, `...EmailsOrTextMessages`, `...OtherUserContent`, `...Name`; vinculados, sin rastreo, App Functionality. |
| H-12 | P1 | **Dictado en iOS sin textos de permiso.** Si la Web Speech API arranca dentro del WKWebView, iOS exige `NSMicrophoneUsageDescription` y `NSSpeechRecognitionUsageDescription`; sin ellas la app se cierra (rechazo 2.1). | `ios/App/App/Info.plist` (no están); `src/lib/speech.ts` | Probar en iPhone real; o añadir ambas claves con texto honesto, o esconder el micrófono si `IS_NATIVE && ios`. |
| H-13 | P1 | **Formulario Data safety sin escribir.** El plan prometía las respuestas listas; no están en el repo ni en `/mnt/project-files/legal/`. | `docs/APP_NATIVA.md:38-40` | Dejar `legal/data-safety.md`: correo, nombre, ID de usuario, ID de dispositivo (token FCM), info financiera (pago: cuentas para recibir; otra: movimientos), contenido del usuario; no compartido; cifrado en tránsito; borrado por app y por web. Igual para las etiquetas de Apple (coherentes con H-11). |
| H-14 | P2 | **Permisos que entran por los plugins** y no se ven en el manifest: `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK` (local-notifications) y los de Firebase Messaging (`c2dm RECEIVE`, `ACCESS_NETWORK_STATE`, posiblemente `AD_ID`). Play pide coherencia entre permisos, Data safety y la declaración de ID de publicidad. | `android/app/src/main/AndroidManifest.xml:49-51`; `node_modules/@capacitor/local-notifications/android/src/main/AndroidManifest.xml:26-29` | Revisar el manifest fusionado del AAB. Si sale `AD_ID`, quitarlo con `tools:node="remove"` y declarar "no usa ID de publicidad". Decidir si se necesita alarma exacta. |
| H-15 | P3 | `docs/APP_NATIVA.md` dice que `versionCode = major*10000+minor*100+patch`; tras volver a 1.0.x eso da 10004 < 10901 (1.9.1). Un AAB hecho a mano sin `VERSION_CODE` no se podría subir encima. | `docs/APP_NATIVA.md:44-45`; `android/app/build.gradle:12,21` | Documentar que siempre se compila con `VERSION_CODE` (CI usa 100000+run). |
| H-16 | P3 | Apple 5.1.1(v): la app exige cuenta para todo. Se defiende por sincronización y compartidas, pero un revisor puede pedir modo sin cuenta. | `documents.ts` (Términos, "Necesitas una cuenta") | Tener lista la explicación para App Review. |

`ITSAppUsesNonExemptEncryption=false` está (Info.plist:5). URL de borrado y de privacidad listas.

---

## QA (F)

| Id | Grav. | Hallazgo | Dónde | Arreglo propuesto |
|---|---|---|---|---|
| F-1 | P1 | **Fallan según el día: 06 y 14.** Hacen clic en "Un día después" `getDate()-1` veces desde el próximo 1. Los días 29-31 eso se pasa al mes siguiente (31 oct → 1 dic; 29-31 ene → marzo; también 31 mar, 31 may, 31 ago) y el gasto no aparece en Movimientos. **Próxima falla: 2026-10-31.** | `e2e/06-create-recurring-expense.spec.ts:13,33`; `e2e/14-deleted-recurring-stays-deleted.spec.ts:20` | `page.clock.setFixedTime('2026-10-15T12:00')` como en el 12. |
| F-2 | P2 | **Dependen de la fecha real, sin reloj fijo**: 35 (escribe `getDate()` como día del mes), 49 (siembra gastos con fecha de hoy), 24 (encabezado con el día de hoy), 10 (nombre del mes actual), `savingsSeed.ts` (meses hacia atrás). Corridas que cruzan medianoche o fin de mes pueden fallar. | `e2e/35-...:15`, `e2e/49-...:14-15`, `e2e/24-...:81-83`, `e2e/10-...:104`, `e2e/savingsSeed.ts:11,22` | Fijar el reloj en cada uno (`page.clock`) y sembrar con fechas fijas. |
| F-3 | — | El de 12-multi-select ('the 10th pay period reads before the 25th') **ya está arreglado** con reloj fijo (a38b0bc, 1.4.0). Los demás tests del 12 usan los datos de ejemplo, que van con la fecha real (riesgo bajo). | `e2e/12-multi-select.spec.ts:82-94` | Nada. Opcional: fijar el reloj para todo el archivo. |
| F-4 | P3 | Test de rendimiento por reloj: `< 500 ms` en CI lento puede fallar. | `src/domain/nlp/parse.test.ts:234-239` | Subir el umbral o medir iteraciones. |
| F-5 | P1 | **Viajes: solo 3 e2e** (crear pagado por bolsillo, que la hoja quepa, presupuesto oculto). Sin e2e: lista En curso / Próximos / Pasados; editar y eliminar viaje; "Añadir gastos de antes"; bolsillo que se acaba (el resto sale del disponible + aviso); viaje pagado desde Mi disponible; apagar "Viaje" en el +; SMS/dictado con "De mi mes"; editar un gasto para meterlo o sacarlo; "Pagado con ahorros" en Análisis; sincronización de `trips` entre dos navegadores; backup (ver H-1). | `e2e/69-trips.spec.ts` | Un spec `70-trips-flows` con esos casos, empezando por bolsillo agotado y backup. |
| F-6 | P2 | **Wallet / métodos de pago**: sin e2e para **eliminar un método** (`cf.deleteMethodTitle`), editar corte/pago/cupo desde la tarjeta abierta, ni el color guardado tras recargar o sincronizar. | `e2e/69-currencies-wallet.spec.ts` | Añadir esos tres. |
| F-7 | P2 | **Monedas extra**: cubierto buscar y agregar JPY a un gasto. Sin e2e: quitar una moneda agregada, usarla en ingreso, recurrente y dictado, que sobreviva al backup y a la nube, y el aviso al **cambiar la moneda principal** (`cf.currencyTitle`, sin aserción). | `e2e/69-currencies-wallet.spec.ts:40-76` | Añadir. |
| F-8 | P3 | **Bolsillos** bien cubiertos (crear, mover, sacar, borrar, backup). Falta: bolsillos en la nube (sync de `savings_pockets` / `savings_moves`) y borrar un bolsillo que paga un viaje. | `e2e/65-savings-pockets.spec.ts` | Añadir un caso de sync y uno cruzado con viajes. |
| F-9 | P2 | **Consents / legal**: cubiertos el registro (casillas y metadata) y la re-aceptación (68). Sin e2e: la página pública `/legal/eliminar-cuenta` sin sesión; que ConsentGate no deje usar la app sin aceptar; que un cambio de versión vuelva a pedir aceptación (lo que H-9 rompería sin avisar). | `e2e/45-...:75-133`, `e2e/68-cloud-sync-consent.spec.ts` | Añadir los tres. |
| F-10 | P2 | **Confirmaciones sin e2e** (el diálogo nunca se afirma): marcar como pagado (`cf.markPaidTitle`), salir sin guardar en el + (`cf.leaveTitle`; solo el de recurrentes en 25), registrar que pagaste en Compartidas (`cf.settlePayTitle`), borrar la conversación de Step up AI (`cf.clearChatTitle`), cambiar moneda (`cf.currencyTitle`), eliminar método (`cf.deleteMethodTitle`). | `src/i18n/texts.ts:2153-2229`; búsqueda en `e2e/*.spec.ts` | Un spec `confirmations` que abra cada uno, cancele (no cambia nada) y confirme. |
| F-11 | P3 | Borrado de cuenta con deudas en compartidas (`shared:unsettled`) sin e2e; el 44 cubre solo el caso limpio. | `e2e/44-logout-clear-local.spec.ts:204` | Añadir el caso de error. |

---

## Tabla de cumplimiento

| Política | Cumple / No cumple | Dónde |
|---|---|---|
| Ley 1581 – aviso con finalidades y derechos | Cumple | `documents.ts:109-215` |
| Decreto 1377 art. 13 – datos del responsable (dirección, teléfono) | **No cumple** (H-3) | `documents.ts:72,122` |
| Ley 1581 arts. 14-15 – plazos de consultas y reclamos | Cumple | `documents.ts:192-196` |
| Decreto 1377 – prueba de la autorización | Cumple, con matices (H-8, H-10) | `0042_consents.sql`, `consent.ts` |
| Decreto 1377 art. 25 – contrato con encargados | Sin evidencia (H-7) ⚖️ | consolas de proveedores |
| Transferencia internacional (EE. UU.) | Cumple | `documents.ts:168-172` |
| Aviso describe todos los datos tratados | **No cumple** (H-2, H-4) | `documents.ts:127-139` |
| Acceso / portabilidad ("exporta todo") | **No cumple** (H-1) | `localRepository.ts:174` |
| Edad 18+ | Cumple | registro + `0042` + términos/privacidad |
| Borrado real coincide con el texto | Cumple casi (H-5) | `0040`, cascades, `DeleteAccountScreen.tsx` |
| Re-aceptación ante cambios | Cumple, frágil (H-9) | `consent.ts`, `ConsentGate.tsx` |
| Play – URL de borrado web | Cumple | `/legal/eliminar-cuenta` |
| Play – Data safety coherente | Pendiente (H-13, H-14) | sin documento |
| Play – permisos justificados | Revisar fusionado (H-14) | `AndroidManifest.xml` + plugins |
| Play – sin READ_SMS ni ubicación | Cumple | `AndroidManifest.xml:49-51` |
| Apple – PrivacyInfo.xcprivacy | **No cumple completo** (H-11) | `PrivacyInfo.xcprivacy` |
| Apple – ITSAppUsesNonExemptEncryption | Cumple | `Info.plist:5` |
| Apple – textos de permiso (micrófono/voz) | **No cumple** si el dictado corre en iOS (H-12) | `Info.plist` |
| Apple 5.1.1(v) – borrar cuenta en la app | Cumple | Ajustes › Perfil › Eliminar cuenta |
| Apple 5.1.1 – login obligatorio justificado | Riesgo bajo (H-16) | Términos |
| Cookies (solo técnicas de Cloudflare) | Cumple | `documents.ts:306-336` |
| Tests deterministas (cero flaky) | **No cumple** (F-1, F-2) | e2e 06, 14, 35, 49, 24, 10 |

## Orden sugerido
1. F-1 antes del 31 de octubre (fijar reloj en 06 y 14). Es solo de tests: no sube versión.
2. PR legal (minor): H-1 (backup con viajes), H-2, H-4, H-5, H-6, H-9, y luego subir la versión del consentimiento.
3. PR tiendas (patch): H-11, H-12, H-14, más `data-safety.md` (H-13).
4. Abogado ⚖️: H-3, H-7, H-10.
5. Specs nuevos: F-5, F-9, F-10, luego F-6, F-7, F-8 y F-11.
