# Mesa A+B · Finanzas y Compartidas (auditoría total, 2026-10-26)

> Solo lectura sobre `main` 1.0.3. Expertos: finanzas-personales, finance-internal, risk-analyst. No cambié código ni corrí tests.
> No repito lo ya corregido. Ninguno de los arreglos de abajo necesita SQL.

## Pendientes heredados

| Id | Estado | Dónde |
|---|---|---|
| N1 salario por SMS | **Cerrado.** La bandeja busca la copia pendiente (±5 %, ±5 días) y la marca recibida. | `src/features/inbox/review.ts:195`, `useInboxReview.ts:186-193` |
| D-5 tasa de repetidos en otra moneda | **Abierto.** La regla guarda una sola tasa, la del día en que se creó. | `RecurringRuleForm.tsx` (`useFxRate`) |
| B7 compartidos en dólares con fecha pasada | **Abierto.** Toma la tasa de hoy, no la de su día. Lo mismo pasa con un gasto propio en otra moneda con fecha pasada: `useFxRate` solo conoce la tabla de hoy. | `src/domain/shared/effect.ts:316-324`, `src/lib/fxRates.ts:177-193` |
| A3 tarjeta con pago después del corte en el mismo mes | **Abierto.** El pago siempre cae en el mes siguiente al corte (por ejemplo, corte el 5 y pago el 20 da el 20 del mes siguiente). Root aún no decide. | `src/domain/credit-card/cycle.ts` (`payYM = cutoff + 1 mes`) |
| C7 plantilla "Compra por $X" | **Abierto.** Root aún no confirma si existe. | `src/domain/nlp/parse.ts` |
| Saldo a favor editado a mano | **Abierto.** El recálculo pisa la edición. | `src/domain/period/carry.ts:116-117` |

## Hallazgos nuevos

### A-1 · Alto · Un viaje pagado con "Todo el bolsillo" paga dos veces el mismo dinero si los gastos tienen fecha futura
- **Escenario:** el bolsillo "Viaje" tiene $1.000.000 y un viaje del 10 al 15 del mes que viene se paga con "Todo el bolsillo". Hoy registras el hotel ($800.000) y el vuelo ($700.000) con fechas del viaje. Esas fechas son futuras, y tienen que serlo para que el gasto quede en el viaje (`tripOn` usa la fecha del gasto).
- **Resultado:** los dos gastos quedan pagados completos por el bolsillo ($1.500.000 en total). Cuando llegan esas fechas, el bolsillo queda en −$500.000, Mis ahorros baja $1.500.000 y el saldo disponible nunca cargó esos $500.000.
- **Causa:** `pocketBalanceNow` solo cuenta movimientos hasta hoy, así que no descuenta lo que ya está comprometido con fecha futura. Además, el tope es `Infinity` cuando `fund.amount` es null.
- **Dónde:** `src/features/trips/funding.ts:31-35`, `src/data/local/trips.ts:40-51`, `src/features/pockets/balance.ts:39`, `NewMovementSheet.tsx:221`.
- **Arreglo:** en `fundLeft` y `fundLeftNow`, restar también lo financiado con fecha futura desde ese bolsillo (es decir, usar el saldo planeado, no el de hoy). Añadir un test unitario.

### A-2 · Medio · Al borrar el bolsillo que paga un viaje, el viaje sigue apuntando a él
- **Escenario:** el viaje "Cartagena" se paga con el bolsillo "Vacaciones" y luego borras ese bolsillo. Su saldo pasa a Sin asignar.
- **Resultado:** en el +, el viaje dice "Se paga con: Sin asignar", pero el bolsillo borrado tiene saldo 0, así que todo sale del saldo disponible sin ningún aviso. En la pantalla del viaje, los gastos ya pagados dicen "desde Sin asignar", aunque los pagó el bolsillo borrado.
- **Dónde:** `src/data/local/pockets.ts:35-44` solo limpia los repetidos, no los viajes. `NewMovementSheet.tsx:220,672` y `TripsScreen.tsx:184` usan "Sin asignar" cuando no encuentran el bolsillo.
- **Arreglo:** en `deletePocket`, pasar `trip.fund.pocketId` a null (Sin asignar, que es donde cae el saldo) y explicarlo en el texto de la ConfirmSheet.

### A-3 · Medio · Los viajes no están en el respaldo
- **Escenario:** exportas un respaldo, lo importas en otro teléfono o después de borrar los datos.
- **Resultado:** los gastos vuelven con `tripId` y `fundedAmount`, pero el viaje no existe. Siguen bajando el bolsillo, ya no aparecen en ninguna pantalla de viajes y no se pueden quitar del viaje. Si importas en el mismo teléfono, los viajes locales se quedan con los movimientos nuevos.
- **Dónde:** `src/data/backup/exportImport.ts:156-214` y `schema.ts`. `docs/VIAJES.md` ya lo marca como pendiente.
- **Arreglo:** añadir `trips` al esquema, a la exportación, a la importación y a `replaceCloud`.

### A-4 · Medio-bajo · Con "Día hábil antes", cualquier ingreso repetido cercano al día de pago se pasa de periodo
- **Escenario:** pagos el 10 y el 25, con "Día hábil antes". Tienes un ingreso repetido "Arriendo que recibo" el día 24. El 25/10/2026 es domingo, así que el pago se adelanta al viernes 23.
- **Resultado:** el arriendo del 24 cuenta en la quincena del 25 y no en la del 10. La quincena del 10 cierra con menos, y el saldo a favor, o el "gasto después del pago adelantado", sale mal.
- **Dónde:** `src/domain/period/resolve.ts:39-41` (cualquier ingreso con `recurringRuleId`) y `period.ts:124-128`.
- **Arreglo:** aplicar `earlyPay` solo a los repetidos cuyo `dayOfMonth` es un día de pago, o a los marcados como salario.

### A-5 · Bajo · La bandeja une sola cualquier ingreso parecido a un repetido
- **Escenario:** el salario es de $3.000.000 el 25. El 21 llega por SMS una prima o una transferencia de $3.000.000.
- **Resultado:** queda marcada como el salario recibido, sin preguntar. El salario real del 25 entra después como un ingreso suelto, en la categoría y el periodo equivocados.
- **Dónde:** `src/features/inbox/useInboxReview.ts:188-193`.
- **Arreglo:** preguntar "¿Es tu salario del 25?" (la propuesta original de N1) en lugar de unirlo solo.

### A-6 · Bajo · "Falta pagar" muestra cada fila con el monto completo, pero suma solo la parte que no pagó el bolsillo
- **Escenario:** una compra de $300.000 con tarjeta en un viaje, de la que el bolsillo pagó $200.000.
- **Resultado:** la fila muestra $300.000, pero el total de la hoja suma $100.000. Las filas no cuadran con el total.
- **Dónde:** `src/features/dashboard/ToPaySheet.tsx:171` frente a `src/domain/totals/outstanding.ts:53`.
- **Arreglo:** mostrar `balanceAmount` en la fila y añadir "· $200.000 del bolsillo".

### A-7 · Bajo · "Dónde más gastas" junta comercios distintos por prefijo
- **Escenario:** tienes gastos "Uber" (transporte) y "Uber Eats" (comida).
- **Resultado:** aparecen como un solo comercio, "Uber", con la suma de los dos.
- **Dónde:** `src/features/analytics/byMerchant.ts:33-41`.
- **Arreglo:** juntar solo cuando el resto del nombre es una sucursal o ciudad (o usar una lista), o no juntar si la categoría es distinta.

### A-8 · Bajo · Una tarjeta borrada deja sus compras pendientes en "Falta pagar" para siempre
- **Escenario:** borras una tarjeta que tiene compras sin pagar.
- **Resultado:** las compras se quedan sin método pero con `cyclePaymentDate`. Siguen en "Falta pagar" (en el grupo de tarjeta), ya no salen en "saldos vencidos" y no hay ningún extracto que pagar para cerrarlas.
- **Dónde:** `src/data/local/localRepository.ts:89-99` y `src/domain/totals/outstanding.ts:42`.
- **Arreglo:** advertir en la ConfirmSheet cuántas compras quedan sin pagar, u ofrecer marcarlas pagadas.

### B-1 · Bajo (por confirmar) · La proyección de un repetido compartido no aparece hasta que el servidor escribe la primera copia
- **Escenario:** creas un repetido compartido que empieza el mes que viene.
- **Resultado:** los meses siguientes no lo muestran como pendiente, porque `upcoming` necesita una copia ya escrita.
- **Dónde:** `src/domain/shared/effect.ts:112` (`if (!last) continue`).
- **Arreglo:** cuando no hay copia escrita, construir la base desde `r.template`.

## Revisado y sin problemas
- Saldo disponible, quincenas, saldo a favor (en cadena y de tipo gasto) y totales: todos usan `balanceAmount` de forma coherente. Análisis y presupuestos cuentan el gasto completo del viaje, como dice VIAJES.md.
- Mis ahorros y bolsillos: Sacar y Mover tienen tope en el saldo, y el saldo de un bolsillo borrado pasa a Sin asignar.
- Borrar un viaje libera lo que pagó el bolsillo (`trips.ts:31-37`). En el formulario de edición, sacar un gasto del viaje le quita el pago del bolsillo.
- Compartidas: los saldos son por moneda. Simplificar, "Todo en una moneda" (con redondeo balanceado) y salir de la cuenta (con tolerancia de redondeo) funcionan, y el servidor bloquea apagar Simplificar cuando ya hay pagos simplificados (0039).
- Cupo de tarjeta: cuenta todas las cuotas de una compra ya hecha.
- Monedas extra: **no hay forma de quitar una moneda extra** en Ajustes (`CurrencyScreen.tsx` solo permite añadir), así que no existe el caso "quitar una moneda con movimientos". Cambiar la moneda principal no convierte los montos ya guardados, y la ConfirmSheet lo dice.
