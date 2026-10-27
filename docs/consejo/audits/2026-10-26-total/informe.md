# Auditoría total de Step Up · 2026-10-26/27 · decisiones de PM y PO

Informes de cada mesa en esta carpeta: `mesa-A-finanzas.md`, `mesa-C-front.md`, `mesa-D-back-seguridad.md`, `mesa-H-legal-qa.md`.
Criterio: se arregla ahora lo que pierde datos o dinero, rompe una política o una tienda, o deja el CI en rojo. Lo demás queda en la lista de pendientes con su prioridad.
Todo salió en **un solo PR**, versión **1.0.1**, para gastar menos minutos de GitHub.

## Hecho en 1.0.1

| Id | Qué | Mesa |
|---|---|---|
| Diálogos | Nuevos: archivar categoría, clave nueva de atajos, rechazar invitación. Al formato nuevo: eliminar repetido, eliminar plan de ahorro, importar respaldo. Tabla al día en `docs/DIALOGOS.md`. | PM/PO |
| D-1 / A-3 / H-1 | Los viajes van en el respaldo (formato 3) y en "reemplazar la nube". | Back, Finanzas, Legal |
| A-1 | Un bolsillo ya no paga dos veces con gastos de fechas futuras. | Finanzas |
| A-2 | Borrar el bolsillo de un viaje lo deja pagando desde Sin asignar. | Finanzas |
| C-4 / C-5 (parcial) | Botón sobre el teclado y `aria-modal` en bolsillos, viajes y hojas de Ajustes. | Front |
| C-12 | Contraste de `--text-faint` en AA (claro y oscuro). | Accesibilidad |
| C-2 / C-3 (parcial) | "Diciembre", "Solo tú", "No participas", "Prestaste". | Front |
| H-2, H-4, H-5, H-6, H-9 | Textos legales al día. La versión del consentimiento va aparte de la fecha (`CONSENT_VERSION`), así que todos vuelven a aceptar. | Legal |
| D-3 / H-12, H-11 | iOS: permisos de micrófono y voz; PrivacyInfo completo. | Legal, Seguridad |
| D-4b, D-5, D-6 | Ingest: no devuelve errores de push, tope de tamaño real y límite por minuto antes del comercio ignorado. **Root redespliega `ingest`.** | Seguridad |
| D-2, D-7, D-8 | Migración 0046 aplicada por el conector y verificada; historial de 0042 a 0046 registrado. | Back |
| F-1 | e2e 06 y 14 con reloj fijo (fallaban del 29 al 31). | QA |
| CI de main | e2e de monedas (JPY) arreglado; también dos toques seguidos en Monedas rápidas y la moneda agregada en el + al abrirlo directo. | QA |

## Hecho en 1.0.2 (pendientes 2 a 8, 2026-10-27)

Finanzas A-4 a A-8, B-1 y la tasa del día para fechas pasadas (0047). Front C-6 a C-11. Rendimiento C-13, C-14. Back D-9, D-11 (0048, pegada por Root), D-12. QA F-2, F-4 y e2e nuevos en `e2e/70-audit-coverage.spec.ts`. Tiendas: `docs/DATA_SAFETY.md` (también en `/mnt/project-files/legal/data-safety.md`), sin alarmas exactas ni ID de publicidad. Quedan: A3 (decisión de Root), D-5 (la regla repetida guarda una sola tasa, a propósito), D-10 (Root limita la key en Google Cloud, pasos en DATA_SAFETY.md), redesplegar send-reminders.

## Pendientes (en orden, antes de 1.0.2)

1. **Abogado (H-3, H-7, H-10):** el Decreto 1377 pide dirección y teléfono del responsable. Lo decide Root (SAS o apartado) con un abogado.
2. **Tiendas (H-13, H-14, D-10):** escribir el formulario Data safety, revisar el manifiesto fusionado de Android y restringir la API key de Firebase en Google Cloud (Root).
3. **C-1:** "Te queda" en Inicio frente a "saldo disponible". PM y PO lo dejan como está: es el titular del diseño Índigo, y la regla de "saldo disponible" aplica a los diálogos.
4. **Front P2:** botones menores de 44 px (C-7), foco en ConsentGate y el tour (C-8, C-9), errores al guardar sin mensaje (C-10), viaje inexistente (C-11), unir las tres hojas en una (C-6).
5. **Finanzas bajos:** A-4 día hábil para cualquier ingreso repetido, A-5 a A-8, B-1; heredados D-5/B7 (tasas por fecha) y A3.
6. **Rendimiento (C-13, C-14):** índice `tripId` y carga partida de los textos.
7. **Back P3:** D-9 purgar borrados a los 180 días (lleva `delete`: va para pegar en SQL Editor), D-11 índice duplicado, D-12 VAPID en send-reminders.
8. **QA:** e2e para viajes, wallet y confirmaciones (F-5 a F-11) y reloj fijo en 35, 49, 24 y 10 (F-2).
