# Auditoría total de Step Up: plan (2026-10-26)

> Solo plan. No he cambiado código, producción ni abierto PRs. Arranco cuando Root dé luz verde.
> Base: main en **1.0.3** (#149), grafo `graphify-out/`, auditorías previas (`auditoria-flujos/informe.md`, `reauditoria.md`, `seguridad/informe.md`, `legal/plan.md`).

## 1. Equipo (consejo `docs/consejo/` + agentes `friday-*`)

| Mesa | Expertos del consejo | Qué revisa |
|---|---|---|
| A · Finanzas | finanzas-personales, finance-internal, risk-analyst | Saldo disponible, quincenas y día hábil, saldo a favor, ahorros y bolsillos (incl. repetidos con bolsillo), viajes (pagar desde disponible o bolsillo), monedas extra y tasas, tarjetas (corte/pago/cupo), presupuestos, análisis |
| B · Compartidas | finanzas-personales, backend, database | Gastos, repetidos, saldar, simplificar, "todo en una moneda", salir, cuentas de pago, proyección de meses |
| C · Front y UX | frontend, ui-ux-design, ux-research, mobile, content-copywriting (agente friday-frontend) | Todos los flujos en móvil claro/oscuro, ES/EN, mayúscula inicial, tour, wallet, viajes, confirmaciones |
| D · Back | backend, database, api-design, integrations, cloud-infra (agente friday-backend) | Supabase (RLS, funciones, migraciones 0039 a 0045 y su historial), edge functions `ingest` y `send-reminders`, FCM Android y Web Push, sync y respaldos |
| E · Seguridad | security, devops | Repetir el checklist de 2026-10-25 sobre lo nuevo: CSP, llaves de atajos, permisos Android/iOS, secretos, `npm audit`, asesores de Supabase |
| F · QA | testing-qa | Qué flujos no tienen e2e; e2e que dependen de la fecha (12-multi-select) |
| G · Rendimiento y accesibilidad | performance-scalability, ui-ux-design | Peso del bundle, consultas pesadas en Dexie, foco/teclado/lectores en hojas y ConfirmSheet, contraste, botones de 44 px |
| H · Abogado | legal (+ risk-analyst) | Términos y privacidad vs. lo que la app hace hoy (FCM, viajes, monedas, bolsillos), 18+ y tabla consents, borrado de cuenta y página web de borrado, Google Play (Data safety, borrado) y Apple (PrivacyInfo, 5.1.1) |
| PM y PO | product-strategy, discovery-orquestador, meta-orquestador | Revisan cada hallazgo, ponen prioridad (crítico/alto/medio/bajo), deciden criterio de confirmación por acción y reparten en PRs |

Cada mesa escribe `docs/consejo/audits/2026-10-26-total/<mesa>.md` y una copia en `/mnt/project-files/auditoria-total/`. PM y PO juntan todo en `informe.md`.

## 2. Flujos a recorrer

**Viejos (se revalidan con lo ya arreglado en 1.4.x):** registro y login (18+, captcha), onboarding, Inicio y saldo disponible, + gasto/ingreso/ahorro, repetidos y sus copias, quincenas y día hábil de pago, saldo a favor, tarjetas y cuotas, presupuestos, análisis y gráficos, bandeja de SMS (fechas, descartar, salario que se une a su repetido N1), atajos de iOS, recordatorios, Compartidas completas, respaldos (exportar e importar), sync y borrado, Step up AI, tour, cerrar sesión, borrar cuenta.

**Nuevos desde la reauditoría:** bolsillos con repetidos (1.5.2), push Android FCM (1.5.x), legal 18+ y re-aceptar (1.6.x), "Dónde más gastas" (1.7.0), monedas por país (1.8.0), wallet de métodos de pago con red y color (1.8.0, 1.0.1, Efectivo 1.0.3), viajes (1.9.0, 1.0.2).

**Pendientes heredados a confirmar:** N2 historial de migraciones, D-5/B7 tasas por fecha, A3, C7, C9, C15. Cruces nuevos que pido revisar en especial: respaldo con viajes, monedas extra y color de tarjeta; borrar un bolsillo que paga un viaje; borrar un método de pago con movimientos; moneda extra quitada con movimientos en esa moneda.

## 3. Cómo validamos que no rompemos políticas

- **Legal y privacidad:** cada dato nuevo (viajes, red y color de tarjeta, monedas) está en la política; `documents.ts` dice lo que la app hace; borrado de cuenta borra también lo nuevo; consents se guardan.
- **Seguridad:** CSP de `public/_headers` sin terceros nuevos sin declarar; RLS en las tablas nuevas (trips, payment_methods.color, consents); asesores de Supabase sin errores.
- **Tiendas:** permisos Android/iOS iguales a lo declarado; sin ubicación; PrivacyInfo al día; URL de borrado.
- **Producto:** reglas de Root (mayúscula inicial, sin teclado propio, sin clases "ad", textos ES y EN, "saldo disponible").
- Salida: una tabla "política · cumple / no cumple · dónde" en el informe.

## 4. Diálogos de confirmación: qué hay y qué falta (leído del código)

**Regla de hoy (docs/DIALOGOS.md):** lo que borra o mueve dinero sin vuelta atrás usa la **hoja de confirmación inferior (ConfirmSheet)**; lo reversible usa un **aviso abajo con "Deshacer"**. Es el diálogo de confirmación (como el de "Descartar" en la bandeja): sube desde abajo con Cancelar y el botón de la acción. En el código se llama ConfirmSheet.

### Ya confirman (ConfirmSheet)
Eliminar movimiento y varios · Sacar de ahorros (+ y bolsillos) · Descartar en la bandeja (y "Descartar siempre") · Salir con datos sin guardar (+, gráfico, presupuesto) · Marcar pagado un ahorro repetido · Saldar en compartidas · Eliminar gasto compartido · Dejar de repetir compartido · Salir de una cuenta compartida · Eliminar y restablecer gráfico · Crear plan y borrar chat de Step up AI · Cambiar moneda principal · Cambiar días de pago · Cerrar sesión · Eliminar presupuesto · Eliminar bolsillo · Eliminar viaje · Eliminar método de pago · Permiso de notificaciones nativo.

### Confirman, pero con un diálogo viejo (pasar a ConfirmSheet para que se vean igual)
- Eliminar repetido (`RecurringRulesScreen`).
- Eliminar plan de ahorro (`DeleteConfirm` en HelpMeSave y PlanCard).
- Importar respaldo, que reemplaza todo (`ImportPreviewSheet`).
- Borrar cuenta: pide contraseña (se queda así; solo revisar el texto final).

### No confirman y deberían (propuesta, PM y PO deciden)
| Acción | Dónde | Propuesta | Por qué |
|---|---|---|---|
| Archivar categoría | Categorías | ConfirmSheet roja | No hay forma de desarchivar en la app |
| Generar clave nueva de atajos | Ajustes · Atajos | ConfirmSheet ámbar | Rompe los atajos del iPhone al instante |
| Rechazar invitación | Compartidas | ConfirmSheet azul | Hace falta otra invitación para volver |
| Activar "Todo en una moneda" o "Simplificar deudas" | Cuenta compartida | Aviso "Deshacer" | Cambia lo que ven todos, pero se puede volver |
| Mover entre bolsillos | Bolsillos | Aviso "Deshacer" | Reversible |
| Quitar moneda extra o rápida | Ajustes · Moneda | Aviso "Deshacer" (o ConfirmSheet si tiene movimientos) | Revisar qué pasa con movimientos en esa moneda |
| Apagar Step up AI | Ajustes · Datos | Aviso "Deshacer" | Revisar si borra el chat |

PM y PO dejan su criterio por fila en el informe; lo que ellos marquen "crítico" va a ConfirmSheet y lo demás a "Deshacer". Todo con textos ES y EN y e2e actualizados.

## 5. Versión

Main está en **1.0.3**. "1.0.1" ya se usó (#143). Para que lo próximo salga como 1.0.1 hay que reiniciar otra vez y repetir el número; para seguir en orden, lo próximo sería **1.0.4** (parche) o **1.1.0** (si entran funciones nuevas). Las actualizaciones del APK no se rompen en ningún caso (el versionCode sale del número de corrida). **Decide Root.**

## 6. Permisos (lo que Root ya dio)

- SQL aditivo: por el conector de Supabase, yo.
- SQL con `delete` o cambios en filas compartidas: dejo `pegar-en-supabase-*.sql` aquí y Root lo pega en SQL Editor.
- Edge functions (`ingest`, `send-reminders`): un comando para la Terminal del Mac.
- Merge a main sin esperar (regla del 2026-10-20), salvo lo que Root pida revisar.

## 7. Orden y reparto

1. **Auditoría (solo lectura), 4 hilos en paralelo:** (1) Finanzas A + Compartidas B; (2) Front/UX C + Accesibilidad G + inventario final de confirmaciones; (3) Back D + Seguridad E + Rendimiento; (4) Abogado H + QA F. Este hilo junta, y PM y PO priorizan.
2. **Root aprueba** la lista de arreglos (una sola vez).
3. **PRs:** uno por mesa con hallazgos (críticos primero) + **un PR de confirmaciones**. El último en llegar a main publica el APK.
4. SQL y edge functions según la sección 6; verifico en producción.

**Riesgos:** PRs paralelos que tocan `texts.ts` y la versión (el último en mergear toma la siguiente); e2e que dependen de la fecha; migraciones con `delete` que necesitan a Root; el historial de migraciones (nunca `db push`).

## 8. Lo que necesito de Root

1. Luz verde para arrancar la auditoría (solo lectura).
2. Versión: ¿1.0.4 seguido, o reiniciar a 1.0.1?
3. ¿De acuerdo con ConfirmSheet para lo crítico y "Deshacer" para lo reversible?
