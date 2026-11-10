---
tags: [consejo, step-up, audit, compartidas]
fecha: 2026-11-10
expertos: [finanzas-personales, product-strategy, frontend, testing-qa, risk-analyst]
previo: compartidas-dia-de-saldar-diseno.md
version_auditada: 1.27.0 (commit d8087e3)
---

# Auditoría completa: cómo se reflejan las cuentas compartidas en tus finanzas

## En pocas palabras (para Root)

Saldos (quién le paga a quién) está bien: con Muxi Org dice que estás a paz y
salvo y que Santiago le paga ~US$21,8 a Emmanuel, y eso cuadra al centavo con el
servidor. Lo que falla es **cómo esa cuenta aparece en Inicio y Movimientos**:
la fila "Le debes / te debe / Le deberás / te deberá".

El error principal: con "Se saldan el día 10" la app junta los gastos por **tu**
mes (del 10 al 9 del mes siguiente, porque cobras el 10 y el 25), no por **el
periodo que paga el grupo** (del 11 al 10, el día 10 incluido). Por eso el GitHub
del 10 de diciembre queda fuera del pago del 10 de diciembre y la app dice
"Le deberás US$4,04" cuando lo correcto es **"Muxi Org te deberá US$15,96"**. Ese
error no es de Muxi Org: le pasa a cualquier cuenta con día de saldar, sea cual
sea el día de pago de cada miembro.

Hay otras 7 fallas, más pequeñas: la tasa de cambio, categorías que no se
actualizan, cuentas sin simplificar que esconden deudas, la última fila del
horizonte, el estado de las repeticiones y dos riesgos menores. Cada una tiene su
arreglo abajo. Nada de esto toca el dinero guardado en el servidor: es cómo cada
teléfono traduce la cuenta a tus finanzas, así que **se arregla solo en la app**.

## Cómo se verificó

Se ejecutó `drafts()` (src/domain/shared/effect.ts) con los datos reales de Muxi
Org (pagos 10/25, settle_day 10, USD fijo 3.182,8) y con cuentas de ejemplo
(viaje, roomies). Resultado de hoy, 10 nov, ya con el pago de Santiago:

| id de la fila | fecha | dice | monto |
|---|---|---|---|
| shared-month:…:2026-11:USD | 10 dic | Le deberás | US$4,04 |
| shared-month:…:2026-12:USD | 10 ene | te deberá | US$15,96 |
| shared-month:…:2027-01:USD | 10 feb | te deberá | US$15,96 |
| shared-month:…:2027-02:USD | 10 mar | Le deberás | US$6,70 (cola del horizonte, F5) |

Lo que espera el grupo para el 10 dic: GitHub 10 dic +20 · Sentry 17 nov +19,33 ·
Railway 17 nov +3,33 · Vercel 15 nov −20 · Workspace 15 nov −2,04 · Bitwarden
13 nov −4,66 = **+15,96**.

## Fallas encontradas

### F1 · ALTA · real · Las filas se agrupan por tu mes, no por el periodo del grupo
- **Qué ves:** 10 dic "Le deberás US$4,04" (−$13.104) en vez de "te deberá
  US$15,96" (≈ +$51.700). Tu quincena del 10 dic queda ~$64.000 más baja de lo
  real. Antes del pago del 10 nov la app decía "te debe 12,63" el 10 nov y
  "te debe 9,05" el 10 dic; el grupo cobró 25,72 el 10 nov (y Santiago pagó eso).
- **Por qué:** `effect.ts:drafts`, `add()` usa `key = monthOf(e.date)` (mes de
  ciclo del usuario, `sync/shared.ts:monthOf`) y solo la fecha de la fila usa
  `nextSettleDay(m.last, settleDay)`. El ciclo [10 nov–9 dic] mete los gastos del
  10 nov (ya pagados el 10 nov) y saca el GitHub del 10 dic.
- **Vale para todas las cuentas con día de saldar:**
  - *Roomies, se saldan el 5, tú cobras el 1:* tu mes es el calendario; el
    arriendo del 3 nov (periodo 6 oct–5 nov, se paga el 5 nov) se junta con el
    internet del 20 nov y la fila cae el **5 dic**: un mes tarde.
  - *Miembros con días de pago distintos:* Ana (cobra el 1) y Beto (cobra 15/30)
    ven montos distintos para el mismo pago del día 5, porque cada uno agrupa por
    su mes. El pago del grupo es uno solo; las filas deberían coincidir.
  - Coincide por suerte solo cuando el día de saldar cae justo antes de tu primer
    día de pago (p. ej. se saldan el 1 y cobras el 15).
- **Arreglo:** ver "Solución recomendada".

### F2 · MEDIA · real en pesos · Tasa de mercado en vez de la tasa fija de la cuenta
- **Qué ves:** US$4,04 → $13.104 (13.104/4,04 ≈ 3.243, mercado). Con la tasa fija
  de "Todo en una moneda" (3.182,8) serían $12.858. Con +15,96: $51.767 vs $50.797.
  Peor con gastos en pesos: tu parte de Bitwarden es $14.825 COP, la cuenta la
  pasa a US$4,66 a la tasa fija y tu fila la devuelve a pesos a mercado: $15.113.
- **Por qué:** `effect.ts:money()` usa `ctx.rate(d.currency, d.date)` =
  `loadRates` del día (`sync/shared.ts`), sin mirar `group.settleRates`. Igual
  `useShared.ts:useToMain` para "Te deben/Debes".
- **Arreglo:** si el balde es la moneda única de la cuenta y tu moneda principal
  tiene tasa fija en ella, convertir la fila del mes con `1/settleRates[main]`.
  Las filas de gastos que pagaste tú (cargo real a tu tarjeta) siguen a mercado.
  **Decide Root** (ver abajo). Cuentas en una sola moneda igual a la tuya: no aplica.

### F3 · MEDIA · presentación · La categoría de tu fila no sigue al gasto
- **Qué ves:** "Github $97.306 · Otros" el 10 dic aunque el gasto de la cuenta
  ya tiene otra categoría. Al llegar el día, el GitHub real hereda "Otros".
- **Por qué:** `reconcileShared` solo calcula `categoryId` cuando la fila es nueva
  (`!prev`); `categoryId` no está en `COMPARED` y el alias de copia→real
  (`d.alias`) arrastra la de la copia. Las copias futuras se escriben hasta 95
  días antes, con la categoría que había ese día.
- **Arreglo:** guardar la categoría que dio la cuenta (como `accountStatuses`);
  si la fila aún tiene esa, seguir la nueva; si la cambiaste tú, se respeta.

### F4 · MEDIA · real · Sin simplificar, las deudas con distintas personas se anulan
- **Qué ves (viaje sin simplificar):** pagaste una cena de $200.000 con Mateo
  (te debe $100.000) y Sofía pagó un taxi de $200.000 contigo (le debes
  $100.000). Saldos e Inicio dicen "Te deben $100.000 / Debes $100.000"; en
  Movimientos **no hay ninguna fila**, aunque vas a sacar $100.000 para Sofía.
- **Por qué:** `drafts` suma a todos los miembros en un solo neto por moneda;
  `balance.ts:totals` (sin simplificar) no netea entre personas.
- **Arreglo:** con la cuenta sin simplificar, una fila por persona y moneda
  (`monthTxId(...)+':'+memberId`), con el nombre ("Le debes a Sofía"). Con
  simplificar encendido sigue el neto (es lo que de verdad se paga). **Decide Root.**

### F5 · BAJA · presentación · La última fila del horizonte sale cortada (y al revés)
- **Qué ves:** 10 mar "Le deberás US$6,70" en Muxi; en roomies "Le deberás
  $50.000" en vez de "te deberá $950.000". El periodo del final solo tiene parte
  de sus copias (el horizonte de 95 días lo corta), así que el signo se invierte.
- **Por qué:** `upcoming(..., until)` corta por fecha; `drafts` emite la fila
  de cualquier mes con copias.
- **Arreglo:** emitir la fila prevista solo de periodos que terminan antes de
  `until`.

### F6 · MEDIA · real (estado) · Repeticiones del servidor: pendiente/pagado frágil
- **Qué ves:** hoy bien (GitHub 10 nov pendiente para ti, 1.26.2). Pero:
  (a) si alguien detiene la regla o se desactiva sola (quien paga sale), sus
  copias pendientes **pasan a "pagado"** solas; (b) una regla que empieza en el
  futuro: su primera vez la escribe el servidor y sale "pagada".
- **Por qué:** `drafts:done()` decide con `firstOf` (start_date de reglas
  **activas**; `shared_snapshot` solo manda activas) y `e.date !== first`.
- **Arreglo:** que el snapshot diga si la escribió el servidor (columna `auto`
  en `shared_materialize`, o mandar también reglas inactivas con su start_date).

### F7 · BAJA · presentación · Con simplificar, la fila no dice quién paga
- **Qué ves:** "Muxi Org te deberá" pero el dinero llega de una persona concreta
  (la de `simplifiedTransfers`), que puede no ser con quien compartiste el gasto.
  Los totales sí cuadran: suma de filas = tu neto en Saldos al centavo
  (`convertedNets` y `convRunning` coinciden; hoy 0 y 0).
- **Arreglo:** en la nota de la fila real, "Te paga Santiago" / "Le pagas a
  Emmanuel" según `simplifiedTransfers`. No en las previstas (cambian).

### F8 · BAJA · riesgo · Pagos y reglas duplicadas
- Los pagos se suman por moneda y saldan los periodos más viejos primero
  (`settle()`): correcto con el nuevo agrupamiento. Un pago de más cae en el
  periodo real más nuevo y lo vuelve "Le debes": aceptable, el servidor no deja
  pagar más de lo debido (`shared_settle`, over_balance).
- Dos reglas **activas** iguales (recrear GitHub sin detener la vieja) duplican
  copias y deuda: no hay protección. Las inactivas no generan copias. No se pudo
  revisar prod desde aquí: **Root confirma** que Muxi no tiene dos activas.
- Una fila del mes con fecha pasada toma la tasa de hoy (`pastDays` solo carga
  fechas de gastos). Se cubre con F2.

## Solución recomendada (F1)

Con `settleDay`, cada movimiento (real o copia) y cada pago entran en el pago
`nextSettleDay(fecha, settleDay)`: el día de saldar incluido, el día siguiente ya
es del pago siguiente. La fila se fecha ese mismo día. Sin `settleDay` todo sigue
igual (mes de ciclo + `monthEndsBefore`): viajes y gastos sueltos no cambian.

- **ids:** `monthTxId(group, due.slice(0, 7), moneda)`. Cada mes tiene un único
  día de saldar (también con 31 → 28 feb), así que hay una fila por pago, no
  cambia el formato del id y no puede haber dos filas para el mismo pago.
  Muxi: `2026-11` pasa a ser "periodo que se pagó el 10 nov" (en 0, se borra) y
  `2026-12` = +15,96 el 10 dic.
- **Evitar dobles y estados heredados:** el borrado de ids viejos y la escritura
  de nuevos ocurren en el mismo `reconcileShared`, en un solo dispositivo no hay
  dobles. Si una fila del mes cambia de fecha, no conservar un "pagado" puesto a
  mano ni `quincenaKey` (eran de otro periodo). Entre dispositivos con versiones
  distintas, las filas cambian hasta que todos se actualicen; no duplican, pero
  conviene actualizar todos el mismo día.
- **Previsión:** "Le deberás/te deberá" solo si el periodo no tiene nada real
  pendiente (igual que hoy) y solo periodos completos (F5).

### Cambios mínimos (un PR, PATCH 1.27.1)
1. `effect.ts:drafts`: `key = settleDay ? nextSettleDay(e.date, settleDay) :
   monthOf(e.date)` en `add()` y en el caso "solo pagos"; `dueOf` = la clave;
   id con `key.slice(0,7)`. Recortar periodos incompletos (F5).
2. `effect.ts:reconcileShared`: fila del mes que cambia de fecha → sin estado a
   mano heredado.
3. F2 (si Root dice "tasa fija"): `money()` recibe la tasa fija para las filas
   del mes del balde único.
4. F3: `accountCategories` junto a `accountStatuses` en `sync/shared.ts`.
5. Texto de ayuda `shared.settleDayHint` (es/en): "Cada pago cubre lo del día
   siguiente al pago anterior hasta el día {day}, incluido."
6. F4 y F6 en PR aparte (F6 necesita migración; F4 cambia filas visibles).

### Tests (testing-qa)
- `effect.test.ts`, fixture "Muxi Org" con los datos reales: hoy → 10 dic
  "te deberá" 1596 USD, sin fila en 10 nov; sin el pago → una sola fila 10 nov
  de 2572; el gasto del día 10 entra en ese pago y el del 11 en el siguiente.
- Roomies settle 5, cobro el 1: gasto del 3 nov cae el 5 nov.
- Dos miembros con días de pago distintos → mismas fechas y montos (invertidos).
- settle_day 31 en febrero; sin settle_day: resultado idéntico al actual.
- Invariante: suma de filas + pagos = `myNets` (Saldos) en todas las fixtures.
- ids estables entre dos ejecuciones; cambio de settle_day no deja filas viejas.
- F2: con tasa fija, 404 USD → $12.858. F3: categoría cambiada en la cuenta se
  sigue; cambiada a mano se respeta. F5: sin fila parcial al final.
- e2e `shared` de settle-day: el monto del día de saldar en Inicio.

## risk-analyst (al final)
- **Dinero real:** F1 y F4 mueven tu presupuesto de la quincena (F1: ~$64.000 en
  la del 10 dic). F2 son ~2 % por fila. Lo demás es presentación.
- **Servidor:** F1–F5 son solo de la app; no hay datos que migrar. F6 sí toca
  `shared_materialize` (migración solo aditiva).
- **Regresión:** el cambio se limita a cuentas con `settleDay`; el resto sigue por
  el camino actual, cubierto por los tests existentes (no se borra ninguno).
- **Versiones:** `money.ts` ya dice "since 1.28.0" con `package.json` en 1.27.0:
  revisar antes de numerar.

## Lo que decide Root
1. ¿Las filas del mes en pesos usan la **tasa fija** de "Todo en una moneda" o la
   del mercado? (Recomendado: fija; tu GitHub pagado con tarjeta sigue a mercado.)
2. Sin simplificar, ¿**una fila por persona** ("Le debes a Sofía") o el neto?
   (Recomendado: por persona.)
3. ¿La categoría de tu fila **sigue a la de la cuenta** mientras no la cambies tú?
   (Recomendado: sí.)
4. ¿Se arregla primero solo F1 + F5 (1.27.1) y luego el resto?
5. Confirmar que Muxi Org no tiene dos reglas activas de GitHub.
