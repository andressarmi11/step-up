# Hilo A: saldos, ciclos de pago, ahorros, análisis y presupuestos

Revisado en main `a70ffaf` (1.3.1). Solo lectura: código de `src/domain/{period,totals,savings,credit-card,budget,analytics}`, `features/{dashboard,analytics,budgets}`, consultas `select` en Supabase y pruebas unitarias de esas carpetas (25 archivos, 239 pruebas, todas en verde). Los casos límite se reprodujeron con un script aparte, sin tocar el repo.

## Hallazgos

### A1 · Alto · El "Saldo a favor" no se recalcula si cambia el periodo que ya cerró
- **Flujo:** cierre del periodo (Inicio, "Saldo a favor").
- **Qué pasa:** `createCarry` (src/features/dashboard/useCarryOver.ts:30) crea `carry:<periodo>` una sola vez, con el monto de ese momento. Si después entra algo con fecha del periodo cerrado (un SMS de la bandeja que se confirma tarde, una edición, un repetido compartido que escribe el servidor, datos que bajan de otro dispositivo), el periodo cerrado queda en negativo y el nuevo conserva el saldo a favor viejo. `carryToCreate` devuelve null porque el id ya existe (src/domain/period/carry.ts:43).
- **Reproducción:** ingreso 1000 el 10/10 y gasto 700 el 15/10, y el 25/10 se crea un saldo a favor de 300. Luego se confirma un gasto de 100 del 24/10. Queda así: periodo cerrado −100, periodo nuevo +300, y no se recalcula. La plata se cuenta dos veces (sobran 100).
- **En prod:** hay un solo saldo a favor (`carry:2026-10-Q1`, 462.386, de Root) y hoy cuadra con el periodo. El riesgo es real, porque la bandeja recibe SMS de la noche del 24 que se confirman el 25.
- **Arreglo propuesto:** recalcular el monto del saldo a favor del periodo anterior cuando cambie algo en ese periodo, o sea en cada `createCarry`. Se actualiza la fila (mismo id) si no fue borrada ni editada a mano, y se borra si el periodo quedó en ≤ 0. Es un parche.

### A2 · Medio · Si no abres la app durante un periodo entero, se pierde su saldo a favor
- **Qué pasa:** solo se mira el periodo inmediatamente anterior (carry.ts, decidido así a propósito para no llenar el historial). Si alguien no abre la app durante un periodo completo (15 días, por ejemplo de viaje), el saldo de N-2 nunca pasa a N-1, y el de N-1 sale más bajo de lo que debería.
- **Arreglo propuesto:** encadenar los periodos que faltan desde el último saldo a favor que existe (con un tope, por ejemplo 3), o aceptarlo y documentarlo. Es una decisión tuya.

### A3 · Medio (latente) · Tarjetas cuyo día de pago cae después del corte, en el mismo mes
- **Qué pasa:** `calculateCreditCardCycle` (src/domain/credit-card/cycle.ts) siempre pone el pago en el mes siguiente al corte. Con corte el 5 y pago el 20 (pasa en varios bancos), una compra del 3/10 debería pagarse el 20/10 y la app dice 20/11. Eso descuadra el periodo de cobro, "Falta pagar" y Análisis en un mes.
- **En prod:** hoy ninguna tarjeta está configurada así (4 con corte 15 y pago 2, y 1 con corte 31 y pago 15), así que no afecta a nadie todavía.
- **Arreglo propuesto:** si `paymentDay > cutoffDay`, el pago cae en el mismo mes del corte. Es un parche, con pruebas para los dos casos.

### A4 · Bajo · Días de pago 29 y 30 (o 30 y 31) en febrero dejan una quincena fantasma
- **Qué pasa:** en febrero los dos días se ajustan al 28. `rangeFromKey('2027-02-Q1')` devuelve el rango de Q2, así que Inicio mostraría dos periodos con las mismas fechas, el primero vacío.
- **En prod:** nadie tiene esos días (3 usuarios con 10/25, 1 con 15/30 y 1 con 30). Con 15/30 funciona bien.
- **Arreglo propuesto:** cuando dos días caen en el mismo, que febrero tenga un solo periodo, o no dejar elegir días de pago a menos de 2 días entre sí. Es un parche.

### A5 · Bajo · Mis ahorros cuenta un ahorro pendiente desde su fecha, aunque no esté marcado como pagado
- **Qué pasa:** `savingsDelta` no mira el estado (src/domain/savings/total.ts:17). Un ahorro repetido con fecha de hoy ya suma a Mis ahorros, pero al marcarlo pagado aparece la confirmación "+X a Mis ahorros" (DIALOGOS 2a), como si todavía no hubiera sumado. El número no cambia; lo que confunde es el mensaje.
- **Arreglo propuesto:** decidir una de dos: o Mis ahorros de hoy solo cuenta lo pagado (y lo pendiente queda como "planeado"), o se cambia el texto del diálogo. Es un parche.

### A6 · Bajo · En Trimestre, las columnas de presupuesto y las tarjetas de gasto cortan meses distintos
- **Qué pasa:** el trimestre va por fechas de calendario (decisión del 2026-10-07), pero los presupuestos se miden por el mes del ciclo de pago (`budgetMonthOf`). Con pago el 10 y el 25, "Oct–Dic" suma en las columnas lo del 10/10 al 9/1, mientras que la torta de categorías suma del 1/10 al 31/12. Al tocar una columna, los movimientos no son los mismos que se ven en la torta.
- **Arreglo propuesto:** dejarlo así y aclararlo en la tarjeta, o medir los presupuestos del trimestre con las mismas fechas. Es una decisión de producto.

## Revisado sin problemas
- Periodos y meses: el 25 al 9 cruzando de mes, febrero, cambio de año, pago mensual el 30 (que se llama "Octubre") y pago el 15/30.
- La resta del periodo excluye lo cancelado, lo de "Sacar" y el saldo a favor que salió. "Falta pagar" no cuenta nada dos veces.
- Las compras con tarjeta cuentan en el periodo en que se pagan, en Inicio, Análisis, presupuestos y gráficos.
- Análisis y presupuestos excluyen préstamos y reembolsos de Compartidas, "Sacar" y el saldo a favor (`countsInAnalytics`).
- El balance de Análisis es ingresos − gastos − ahorrado, igual que en los gráficos.
- Presupuestos: avisa al 80%, nunca bloquea, y los meses se suman bien en un trimestre o un año.
- La fecha de "hoy" sale de la hora local del dispositivo; las cuentas de fechas usan UTC sin zona horaria.
- Hay código sin usar: `monthlySeries` (src/domain/analytics/series.ts) cuenta por fecha de calendario y no la usa ninguna pantalla. Convendría borrarla para que nadie la reutilice por error.
