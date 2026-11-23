---
proyecto: step-up
fecha: 2026-11-23
tipo: mesa de sabios (solo diseño, sin código)
expertos: [finanzas-personales, ui-ux-design, frontend, testing-qa, risk-analyst]
alcance: compra con tarjeta visible en la quincena de la compra y en la del pago
---

# Mesa 2026-11-23: compras con tarjeta entre quincenas

Pedido de Root (con 3 capturas): hoy una compra con tarjeta sale en la
quincena en que se **compró**, con su círculo de "pagado", pero el dinero se
descuenta en la quincena en que se **paga** el extracto, donde no aparece
nada. Para marcarla hay que volver a la quincena de la compra, y en la del
pago no se entiende por qué queda lo que queda.

Lo que pide:

1. Al comprar, la fila sale en Movimientos como pendiente en la quincena de
   la compra, **sin** poder darle check.
2. En la quincena (o mes) en que se paga, sale otra vez y **ahí sí** se marca.
3. Al marcarla deja de estar pendiente en las dos.

Se leyó `graphify-out/GRAPH_REPORT.md` y, por lo que señaló:
`domain/period/resolve.ts` (periodo de REGISTRO vs de COBRO),
`domain/period/chargeDate.ts`, `features/transactions/groupByPeriod.ts`,
`filters.ts`, `TransactionsScreen.tsx`, `TransactionRow.tsx`,
`domain/credit-card/partialPayment.ts`, `docs/FINANCIAL_LOGIC.md` y el
CHANGELOG de 1.30.0 (D11 a). No se tocó código.

## Cómo funciona hoy (verificado en el código)

- La lista agrupa por **periodo de registro** (`recordPeriodKey`, la fecha
  de compra). Por eso Smart Fit (12 Nov), Playstation y Amazon (16 Nov) salen
  en la Quincena del 10.
- El "Restante" de cada quincena y "Te queda" usan el **periodo de cobro**
  (`cyclePaymentDate`). Smart Fit resta en la Quincena del 25 (paga el 2 Dic);
  Playstation y Amazon en la Quincena del 25 de diciembre (pagan el 2 Ene).
- Las fechas de corte y pago se **guardan** en la compra
  (`cycleCutoffDate`, `cyclePaymentDate`): cambiar el día de corte en Ajustes
  no mueve compras ya hechas.
- La prueba con las capturas: en la Quincena del 25, Salario 3.952.000 menos
  lo que se ve (3.086.362) daría 865.638, pero dice **695.853**. Faltan
  **169.785** que no salen en la lista: es el extracto del 2 Dic (Smart Fit
  86.460 + 83.325 de otras compras de ese corte que no salen en las capturas).
  Ese es exactamente el hueco que Root describe.
- Incoherencia extra: el encabezado "16 NOV −$536.128" de la Quincena del 10
  **sí** suma Playstation y Amazon, pero el Restante de esa quincena no. El
  mismo dinero cuenta en un número y no en el de al lado.

## Hallazgos y postura de cada experto

| # | Experto | Sev. | Hallazgo |
|---|---|---|---|
| TP-1 | finanzas-personales | P1 | La quincena del pago resta 169.785 sin mostrar de qué. Va contra la regla de la app: cada peso que baja el Restante tiene que tener una fila que lo explique. |
| TP-2 | ui-ux-design | P1 | El círculo de pagado está en el lugar equivocado: invita a marcar pagada una compra el día que se hace, cuando todavía no se ha pagado nada. |
| TP-3 | finanzas-personales | P2 | El encabezado del día (−$536.128) cuenta compras con tarjeta que el Restante no cuenta. |
| TP-4 | frontend | P2 | La idea se puede hacer **solo en la presentación**: es la misma fila mostrada dos veces, no dos movimientos. Ni la base de datos, ni la sincronización, ni las cuentas cambian. |

**finanzas-personales.** De acuerdo con la idea. Es la decisión A-7 llevada
a la lista: el presupuesto ya cuenta por fecha de compra y el flujo de caja
por fecha de pago. La lista hoy solo muestra la mitad "compra". Con el
reflejo en la quincena del pago, el Restante de esa quincena por fin cuadra
con lo que se ve. Condición: la fila de la quincena de la compra **no** puede
sumar en ningún total de esa quincena (ni en el encabezado del día), porque
ahí no salió dinero.

**ui-ux-design.** Una sola fila "verdadera" (la del pago, con círculo) y una
fila "eco" (la de la compra) que se distingue sin leer: en vez del círculo,
un ícono de tarjeta en un círculo punteado; el monto en gris; debajo
"Se paga el 2 Dic · Quincena del 25 ›". Tocar el ícono o esa línea lleva a la
quincena del pago (no marca nada). Tocar el resto de la fila abre el
movimiento como siempre, para editar. En la quincena del pago, el día sale
como "2 DIC · Pago Mastercard Black" con el total del extracto, y cada compra
dice de cuándo es ("Compra del 12 Nov").

**frontend.** Cambio pequeño y aislado: en `TransactionsScreen` la ventana
del mes incluiría también las compras con tarjeta cuyo **periodo de cobro**
cae en el mes visible; `groupByPeriod` mete cada compra con tarjeta en su
periodo de registro como eco (`role: 'eco'`) y en su periodo de cobro como
fila normal; si los dos coinciden, sale una sola vez. Las cuentas
(`calculatePeriodBalance`, "Te queda", Análisis, presupuestos, "Hoy llevas",
cuadre) **no se tocan**: ya usan el periodo correcto. Lo único de cuenta que
cambia es `groupByDay`: el eco no suma en el neto del día.

**testing-qa.** Unit tests en `groupByPeriod.test.ts` (eco + fila de pago,
mismo periodo = una fila, `quincenaKey` manual, cuotas, abono parcial,
filtros) y actualizar la e2e 18 (la compra sigue "registrada" en su mes, como
dice el test, ahora como eco, y se marca en el mes del pago). Ningún test se
borra.

**risk-analyst.** Riesgo principal: que alguien lea el eco como un gasto más
y crea que se cobra dos veces. Se mitiga con el estilo (gris, sin círculo, no
suma) y el texto "Se paga el…". Segundo riesgo: que el cambio se cuele en
alguna cuenta. Se mitiga dejando todo en presentación y con un test que
compruebe que Restante, "Te queda" y el neto del día no cambian con el eco.

## Riesgos revisados

| Tema | ¿Se rompe? | Por qué |
|---|---|---|
| Puedes gastar hoy / Te queda | No | Ya usan el periodo de cobro; el eco es solo dibujo. |
| Restante por quincena | No cambia el número | Ahora además se ve de dónde sale. |
| Flujo de caja / Análisis | No | A-7: flujo y Análisis por fecha de pago, igual que hoy. |
| Presupuestos y alerta del 80 % | No | Siguen por fecha de compra (A-7). |
| "Hoy llevas" (1.26.1) | No | Cuenta por día de creación; la fila de pago es la misma compra, no una nueva, y no se crea nada al marcar. |
| Cuadre con el banco | No | Marcar una compra no mueve dinero de cuentas; el "Pago tarjeta" con cuenta (D11 a) sigue igual (ver D2). |
| Compartidas | No | Un gasto compartido pagado con tarjeta sigue la misma regla; las filas "Le debes a…" no son de tarjeta y no tienen eco. |
| Encabezado del día | Cambia (a mejor) | El eco deja de sumar: "16 NOV" ya no dice −$536.128 (ver D3). |

## Casos borde

- **Compra y pago en la misma quincena** (pago mensual o corte cerca): sale
  una sola vez, normal, con círculo.
- **Editar** desde cualquiera de las dos filas abre el mismo movimiento. Si
  cambia la fecha o la tarjeta, se recalculan corte y pago y las dos filas se
  mueven juntas.
- **Borrar** desde cualquiera de las dos: es un solo movimiento. El
  "¿Seguro?" dice "Se borra de las dos quincenas".
- **Cambiar el día de corte** en Ajustes: no mueve compras hechas (fechas
  guardadas), igual que hoy. Solo las nuevas.
- **Pago parcial** ("Pagué otro monto"): ya crea un abono en este extracto y
  un saldo pendiente en el siguiente. El saldo pendiente es una fila de
  tarjeta normal: sale en la quincena de su pago, sin eco (no tiene compra).
- **Cuotas**: cada cuota ya es su propio movimiento; cada una tendría su eco
  en su quincena de registro y su fila en la del pago. Para no llenar la
  lista, el eco de cuotas sale solo para la cuota 1 ("En 6 cuotas, la 1 se
  paga el 2 Dic").
- **Movida a mano de quincena** (`quincenaKey`): hoy esa decisión gana sobre
  el ciclo de la tarjeta. Se mantiene: si la moviste a mano, sale solo donde
  la pusiste.
- **Pendientes / Todos**: en Pendientes, el eco sale mientras la compra no
  esté pagada y desaparece al marcarla (de las dos quincenas). En Todos, el
  eco queda en gris con "Pagado el 2 Dic".
- **Buscar**: la búsqueda muestra la compra **una sola vez** (con las dos
  fechas en el subtítulo), no dos.
- **Filtro de una tarjeta / chip "En tarjeta"**: igual, una fila por compra
  y por quincena.
- **Contador "11 movimientos" y totales del encabezado**: el eco no cuenta
  (ver D3).
- **Calendario**: ya marca en ocre el día de pago de la tarjeta; no cambia.

## Decisiones para Root (con recomendación)

**D1. Cómo sale en la quincena del pago.**
- **A (recomendada): cada compra como fila propia**, bajo el día del pago,
  con el día titulado "2 DIC · Pago Mastercard Black −$169.785". Es la idea
  de Root tal cual y el encabezado del día ya da el total del extracto.
- B: un bloque por extracto (una fila "Mastercard Black · extracto del
  2 Dic" que se abre y muestra las compras). Más corto si hay 20 compras,
  pero esconde las filas y suma una pantalla nueva.

**D2. Qué pasa al marcar la última compra pendiente de un extracto.**
- **A (recomendada): sale la misma hoja que hoy en Tarjetas → "¿De qué
  cuenta salió el pago?"** (con "Solo marcar pagado"), para que el cuadre con
  el banco cuadre (decisión D11 a). Las compras anteriores se marcan sin
  preguntar.
- B: marcar solo cambia el estado, como hoy en la lista; el pago con cuenta
  se hace solo desde Tarjetas.

**D3. El eco en la quincena de la compra, ¿suma en el encabezado del día y
en el contador?**
- **A (recomendada): no.** El día muestra a la derecha "En tarjeta $86.460"
  en gris, y bajo el título de la quincena una línea "3 compras en tarjeta ·
  $622.588 · se pagan después". Así ningún número de esa quincena cuenta
  dinero que no salió.
- B: dejarlo como hoy (el día suma las compras con tarjeta aunque el
  Restante no).

## Mockups

`mockups.html` (abrir en el navegador) y `mockups-light.png` /
`mockups-dark.png`. Muestran con los datos reales de las capturas:

1. **Antes**: Quincena del 10 como hoy.
2. **Después · Quincena del 10**: Smart Fit, Playstation y Amazon como eco.
3. **Después · Quincena del 25**: el 2 Dic con Smart Fit y el resto del
   extracto; ahora se ve por qué el Restante es 695.853.
4. **Después · Quincena del 25 Dic**: el 2 Ene con Playstation (US$91.60) y
   Amazon (US$69.95).
5. **Al marcar**: Smart Fit pagado en la Quincena del 25; en la Quincena del
   10 desaparece de Pendientes (y en Todos queda gris "Pagado el 2 Dic").
6. **Opción B de D1**: el bloque por extracto, para comparar.

Nada se construye sin la luz verde de Root.
