# Google Play: formulario Data safety y permisos (auditoría H-13, H-14, D-10)

Respuestas listas para copiar en Play Console > Contenido de la app > Seguridad de los datos.
Revisar si cambia lo que la app guarda o envía (y los textos legales, `src/features/legal/documents.ts`).

## Preguntas generales

| Pregunta | Respuesta |
|---|---|
| ¿La app recopila o comparte datos del usuario? | Sí, recopila. No comparte. |
| ¿Los datos se cifran en tránsito? | Sí (HTTPS a Supabase y a FCM). |
| ¿El usuario puede pedir que se borren? | Sí: Ajustes > Cuenta > Eliminar cuenta, y por correo (https://stepup-finance.com/legal/eliminar-cuenta). |
| ¿La app es para niños? | No. Solo mayores de 18 (casilla al registrarse). |

## Datos recopilados

Ninguno se comparte con terceros ni se usa para publicidad. Todos son para "Funcionalidad de la app" y "Administración de la cuenta". Se recopilan al crear la cuenta, que es obligatoria: los movimientos viven en el teléfono y se sincronizan con Supabase para tenerlos en todos los dispositivos.

| Tipo en Play | Qué es en Step up | ¿Obligatorio? |
|---|---|---|
| Información personal > Nombre | Nombre del perfil, nombre en cuentas compartidas | Opcional |
| Información personal > Dirección de correo | Correo de la cuenta | Obligatorio con cuenta |
| Información personal > ID de usuario | ID de Supabase | Obligatorio con cuenta |
| Información financiera > Información de pago | Cuentas para recibir pagos en Compartidas (nombre del banco y número que la persona escribe) | Opcional |
| Información financiera > Otra información financiera | Movimientos, presupuestos, ahorros, viajes, métodos de pago (sin números de tarjeta) | Obligatorio con cuenta |
| Mensajes > Otros mensajes de la app (SMS) | Texto de los SMS del banco que la persona envía con el Atajo; se borran a los 15 días | Opcional |
| Mensajes > SMS o MMS | Avisos del banco (Android): texto de las notificaciones de la app de SMS y de las apps de bancos que traen la palabra del banco. Se leen en el teléfono con el acceso a notificaciones; los códigos de un solo uso se descartan ahí. Recogido, no compartido, cifrado en tránsito, se borra a los 15 días | Opcional (divulgación con "Acepto" antes de pedir el acceso) |
| Información financiera > Otra información financiera | Los movimientos que vienen en esos avisos (monto, comercio, últimos dígitos de la tarjeta) | Opcional (mismo switch) |
| Contenido generado por el usuario > Otro | Notas y descripciones de los movimientos | Opcional |
| Identificadores del dispositivo > ID de dispositivo u otros | Token de notificaciones (FCM) | Opcional (solo si activa avisos) |

No se recopila: ubicación, contactos, fotos, audio (el dictado lo hace el reconocimiento de voz del sistema; la app solo recibe el texto), historial web, ID de publicidad, datos de salud.

## Permisos del APK (manifiesto fusionado, revisado 2026-10-27)

| Permiso | De dónde | Para qué |
|---|---|---|
| INTERNET, ACCESS_NETWORK_STATE | App, Firebase | Sincronizar y recibir avisos |
| POST_NOTIFICATIONS | App | Recordatorios y avisos de SMS |
| BIND_NOTIFICATION_LISTENER_SERVICE | App (`BankNotificationService`, `exported="false"`) | Avisos del banco: lo da la persona en Acceso a notificaciones, tras la divulgación. Sin READ_SMS |
| RECEIVE_BOOT_COMPLETED, WAKE_LOCK | local-notifications | Que los recordatorios sigan tras reiniciar |
| c2dm RECEIVE | Firebase Messaging | Push |
| SCHEDULE_EXACT_ALARM | **Quitado** (`tools:node="remove"`): Play solo lo da a apps de alarma o calendario. Los recordatorios usan una alarma inexacta (unos minutos de diferencia). |
| AD_ID | **Quitado**: la app no usa ID de publicidad. En Play: "¿Usa ID de publicidad?" → No. |

## La API key de Firebase (D-10, lo hace Root una vez)

La key de `android/app/google-services.json` es pública por diseño, pero conviene limitarla:

1. Google Cloud Console, proyecto `step-up-f9683` > APIs y servicios > Credenciales.
2. Abrir la key "Android key (auto created by Firebase)".
3. Restricciones de aplicación: Apps de Android. Agregar el paquete `com.stepupfinance.app` con el SHA-1 de la firma (el de debug hoy; el de Play cuando se publique).
4. Restricciones de API: Firebase Cloud Messaging API, Firebase Installations API, FCM Registration API.
5. Guardar.
