# Hilo B · Flujo 2: Compartidas (auditoría solo lectura, 2026-10-26)

Base: main en 1.3.1 (a70ffaf). Leído: docs/COMPARTIDAS.md, src/domain/shared/{balance,effect,simplify,split,money}.ts, src/data/sync/shared.ts, src/features/shared/GroupParts.tsx, migraciones 0024, 0027, 0032, 0033 y 0035 (versión vigente de cada función).
Pruebas: unit de domain/shared + data (96/96 en verde), e2e `56-shared-accounts` (9/9 en verde) y un script de reproducción con las fixtures del dominio (`scratchpad/aud/repro.ts`, no se sube). Prod: solo `select`.

## Resumen

| Gravedad | Cantidad |
|---|---|
| Crítico | 0 |
| Alto | 2 |
| Medio | 4 |
| Bajo | 2 |

Prod hoy está sano: 4 cuentas, 7 reglas activas y en cada una la última copia coincide con la regla (monto, reparto, quién paga, tipo); ninguna regla tiene a alguien que salió; quienes salieron no tienen filas pendientes. Los hallazgos son de código: aparecen la primera vez que alguien sale de una cuenta con repetidos o edita una copia.

## Hallazgos

### B1 · Alto · Salir de una cuenta deja para siempre las filas futuras de los repetidos
- **Cómo reproducir:** en una cuenta con un gasto que se repite (pagado por mí), salir de la cuenta con saldo en cero. En Movimientos siguen las copias de los próximos meses ("Arriendo", pendiente) y las filas del mes "X te debe" de esos meses, con sus recordatorios.
- **Evidencia:** `shared_snapshot` solo devuelve cuentas donde soy `active` (0035, línea ~311 `m.status = 'active'`); `reconcileShared` solo borra filas de cuentas que vienen en el snapshot (`src/domain/shared/effect.ts:367-370`). Las filas de copias futuras (`shared:rec:…`, `shared-month:…` de meses por venir) ya no se borran nunca. Script: 6 filas futuras antes de salir, 0 borradas al salir.
- **Arreglo propuesto:** al salir (o al ver que una cuenta desapareció del snapshot), borrar las filas de esa cuenta que sean copias proyectadas (`sharedExpenseId` empieza por `rec:`) y las filas del mes con fecha posterior a hoy; lo real (pagado) se queda como historia.
- **Versión:** parche.

### B2 · Alto · Cuando alguien sale, los repetidos donde participa se detienen solos y sin aviso para todos
- **Cómo reproducir:** cuenta de 3 con "Netflix" mensual repartido entre los 3. Uno sale (con saldo en cero). En la siguiente sincronización de cualquiera, la regla se apaga: el mes siguiente no se anota y las proyecciones desaparecen. Nadie ve un mensaje.
- **Evidencia:** `shared_splits_ok` rechaza miembros con `status = 'left'` (0024:78-104) y `shared_materialize` desactiva la regla cuando el reparto no es válido o quien paga salió (0035:120-130). `shared_leave` solo cambia el estado (0033:204), no toca las reglas.
- **Arreglo propuesto:** en `shared_leave`, sacar al que sale del reparto de las reglas activas y repartir de nuevo entre los que quedan (o, si quien sale es quien paga, apagar la regla) y avisar en la cuenta ("Netflix dejó de repetirse porque X salió" / "ahora se divide entre 2"). Decisión de producto para Root: ¿repartir de nuevo o detener con aviso?
- **Versión:** menor (migración nueva + texto).

### B3 · Medio · Editar la última copia de un repetido cambia las proyecciones, pero no lo que el servidor anotará
- **Cómo reproducir:** "Arriendo" mensual de 90.000; editar la copia de octubre a 120.000. Noviembre, diciembre y enero se proyectan en 120.000 (y "X te debe 80.000"), pero el 10 de noviembre el servidor anota 90.000 y la fila cambia sola.
- **Evidencia:** `shared_edit_expense` no toca la regla ("la regla no cambia", 0032:51); `upcoming()` copia la última anotada, no la regla (`effect.ts:108-116`); `shared_materialize` usa `r.amount`/`r.splits` (0035:131-135). Script: proyecciones con 120.000. Además no hay forma de cambiar el monto de la regla (subió Netflix): hay que detenerla y crear otra.
- **Arreglo propuesto:** al editar una copia de un repetido, preguntar "Solo esta / Esta y las siguientes" (como en los repetidos propios); "las siguientes" actualiza la regla (función nueva `shared_edit_recurring`). Mientras tanto, proyectar desde la regla (agregar monto y reparto de la regla al snapshot) y no desde la última copia.
- **Versión:** menor.

### B4 · Medio · Cualquier miembro puede eliminar un gasto que anotó otro
- **Cómo reproducir:** Sofía anota "Mercado 300.000" pagado por ella. Mateo (que le debe su parte) abre el gasto y ve "Eliminar gasto"; al eliminarlo desaparece su deuda. Editar sí está limitado a quien lo anotó.
- **Evidencia:** UI muestra eliminar a todos (`src/features/shared/GroupParts.tsx:207-210`, solo editar mira `e.mine`); el servidor solo pide ser miembro (`shared_delete_expense`, 0027:35-37). `shared_edit_expense` sí exige `created_by` (0032:72).
- **Arreglo propuesto:** mismo criterio que editar: solo quien lo anotó (o quien pagó) elimina; los demás no ven el botón. Decisión de Root si prefiere dejarlo abierto (Splitwise lo deja abierto pero con historial).
- **Versión:** parche.

### B5 · Medio · Apagar "Simplificar deudas" después de pagos simplificados deja deudas cruzadas que pueden impedir salir
- **Cómo reproducir:** A le debe 100 a B y B le debe 100 a C. Con simplificar, A le paga 100 a C. Se apaga simplificar: Saldos muestra A→B 100, B→C 100 y C→A 100. Sin simplificar, salir exige cada par en cero (`canLeave`), así que nadie sale sin tres pagos circulares. Peor si B ya salió con neto en cero mientras estaba simplificado: A queda debiéndole a alguien que ya no ve la cuenta. Lo mismo al apagar "Todo en una moneda" con pagos hechos en la moneda única: vuelven a aparecer la deuda en USD y una a favor en COP.
- **Evidencia:** `shared_settle` simplificado acepta pagos entre quienes no se deben (0033:136-142); `shared_leave` sin simplificar exige pares en cero (0033:193-202); `shared_set_simplify` y `shared_set_settle_currency(null)` no miran si hay pagos así (0032:41-48, 0033:83-86); el interruptor no avisa (`GroupParts.tsx:495`).
- **Arreglo propuesto:** no dejar apagar simplificar (ni la moneda única) si ya hay pagos que dependen de ella, o avisar antes con un ConfirmSheet; y que `shared_leave`/`canLeave` usen el neto cuando haya habido pagos simplificados.
- **Versión:** parche.

### B6 · Medio · Con "Todo en una moneda" la fila del mes no cuadra con Saldos por unos pesos, y puede quedar una fila de 3 pesos para siempre
- **Cómo reproducir:** cuenta simplificada en COP con 7 gastos de 1,01 USD que pagó otro (mi parte 0,34). Saldos: "Debes 7.577"; la fila del mes dice "Le debes 7.574". Tras saldar exactamente lo de Saldos queda una fila pendiente de unos pesos (o salir deja una fila viva, ver B1).
- **Evidencia:** `drafts` convierte y redondea gasto por gasto (`effect.ts:151-152`); Saldos y el servidor convierten el neto por moneda (`simplify.ts:104-111`, `shared_net_in` 0033:49). Script: 7.574 vs 7.577.
- **Arreglo propuesto:** en `drafts`, sumar por moneda y mes en la moneda original y convertir una vez por mes (o repartir el residuo del neto convertido en el último mes), para que la suma de filas sea igual a Saldos.
- **Versión:** parche.

### B7 · Bajo · Un gasto en dólares anotado con fecha pasada queda con la tasa de hoy, no la de su día
- **Cómo reproducir:** el 26-oct anotar un gasto compartido de 20 USD con fecha 10-oct. La fila queda con la tasa del 26-oct, no la del 10-oct como dice COMPARTIDAS.md ("desde su fecha queda fija con la tasa de ese día").
- **Evidencia:** `money()` usa `ctx.rate` (tasa del día de hoy) al escribir la fila por primera vez (`effect.ts:288-294`); además compara `updatedAt` (UTC) con la fecha local (`:288`), de 7 p. m. a medianoche en Colombia puede fijar un día antes.
- **Arreglo propuesto:** pedir la tasa de la fecha del movimiento (fx_rates guarda una por día) cuando la fecha ya pasó; comparar con la fecha local.
- **Versión:** parche.

### B8 · Bajo · El margen de redondeo de "Todo en una moneda" deja pagar o salir con unos pesos de más
- **Cómo reproducir:** cuenta en una moneda con 2 monedas y 8 miembros (incluye a los que salieron): `shared_settle` acepta hasta 16 unidades por encima de lo debido y `shared_leave` deja salir con hasta 16 de saldo.
- **Evidencia:** `shared_currency_count` cuenta todos los miembros, también los que salieron (0033:38-45), y se suma siempre en `shared_settle` (0033:137-138). El comentario dice "media unidad por persona", el cálculo da una unidad entera.
- **Arreglo propuesto:** contar solo miembros no `left` y aplicar el margen solo en el último pago (cuando el saldo llega a cero).
- **Versión:** parche.

## Revisado y bien
- Fórmulas de saldo cliente vs servidor (`pairBalance`/`shared_pair`, `memberNets`/`shared_net`, signos de ingreso/retiro y fondo común) coinciden.
- `settle()` de las filas del mes: pagos saldan los meses viejos primero y lo pagado de más cae en el último mes real; las copias proyectadas no se saldan.
- Repartos (iguales/porcentaje/exacto) suman siempre el total; centavos USD bien.
- Fechas de repetición (31 → 28/29 feb → 31 mar) iguales en cliente (`ruleDate`) y servidor (`shared_rec_date`); el `today` que manda la app se acota a ±1 día del servidor.
- Borrar la única copia de una regla también la detiene.

## Qué arreglaría primero
1. B1 y B2 juntos (salir de la cuenta): un PR menor con migración.
2. B3 (editar repetidos "esta y las siguientes").
3. B4 y B5 (decisiones de producto rápidas de Root).
4. B6, B7, B8 en un parche de redondeos/tasas.
