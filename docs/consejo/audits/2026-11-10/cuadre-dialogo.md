---
proyecto: step-up
fecha: 2026-11-10
tipo: audit
expertos: [finanzas-personales, ui-ux-design, content-copywriting, database, risk-analyst]
alcance: Cuadre con el banco, una sola pregunta + diálogo Faltante/Sobrante + "Ajuste de cuadre" que cuenta en quincena y mes (prototipo sobre 1.24.0)
tags: [audit, cuadre, reconcile, inicio, sync]
---

# Consejo 2026-11-10 (3): el diálogo del cuadre

Mesa focalizada pedida por Root (sin esperar OK). Se leyeron
`graphify-out/GRAPH_REPORT.md`, `cuadre-banco.md`, `cuadre-diferencia.md`,
las seis capturas de `/mnt/project-files/cuadre-banco/dialogo/` y
`prototipo.diff` (no se aplicó). Del código: `domain/reconcile/reconcile.ts`,
`features/reconcile/marks.ts`, `isReconcileAdjust`/`countsInAnalytics`/
`isCashMove` en `domain/types.ts`, `domain/period/today.ts`,
`domain/totals/{available,cashWallet,gmf}.ts`, `cardPayment` en
`domain/nlp/bankSms.ts`, `toCashMove` en `features/inbox/review.ts`,
`ConfirmSheet.tsx`, la tabla `public.settings` (0001, 0034, 0036). No se
cambió código.

**La decisión de Root no se discute.** Una pregunta, diálogo con Se
esperaba / Tienes / Faltante o Sobrante, Guardar crea "Ajuste de cuadre"
que cuenta en la quincena y el mes, Cancelar no hace nada. Abajo, solo
riesgos y mejoras para que funcione bien.

## Lo más importante

Desde el prototipo, "Te queda" cuenta los movimientos **pagados y
pendientes**, pero "Se esperaba" solo cuenta los **pagados de cuentas y
efectivo**. Entonces, si la diferencia viene de algo **ya anotado** (un
estado que falta marcar, un método equivocado, un movimiento entre tus
propias cuentas), el ajuste lo cuenta **dos veces** en la quincena. El
ajuste solo es correcto cuando la diferencia viene de algo que **no se
anotó**. Casi todos los riesgos de abajo salen de aquí, y casi todos se
arreglan con un cálculo del total mejor hecho (paso 4) y con mostrar los
pendientes antes del diálogo.

Tres casos que hoy, en el prototipo, dan un ajuste falso **cada mes**:

| Caso | Qué pasa | Efecto en "Te queda" |
|---|---|---|
| **Pago de la tarjeta de crédito** | Las compras van en el método tarjeta (no se suma). El pago desde Bancolombia no se anota: `cardPayment` lo trata como "dinero entre tus productos". El banco baja y la app no lo ve | Faltante = el pago de la tarjeta. El ajuste **resta otra vez** compras que ya restaron. Doble conteo, cada mes |
| **Retiro "Pasar a efectivo"** | `toCashMove` deja `paymentMethodId` = la cuenta. `movedSince` lo resta de la cuenta, pero nunca lo suma al efectivo | En el total el dinero desaparece: faltante = los retiros. Doble conteo |
| **Salario pendiente que ya llegó** (el caso real de Root) | El esperado no lo suma (está pendiente). "Te queda" sí lo suma | Sobrante = salario. El ajuste lo **suma otra vez**: es el bug de 3 millones de 1.22.0 |

## 1. ¿El diseño es claro y suficiente?

**finanzas-personales.** Es claro y alcanza para el caso simple: algo que
no se anotó. No alcanza tal como está en el prototipo por los tres casos de
arriba y porque el usuario no ve **desde cuándo** ni **qué cuentas** se
suman.

**ui-ux-design + content-copywriting.** Mejoras concretas (mantienen
Guardar/Cancelar y las tres filas):

| Dónde | Prototipo | Propuesta |
|---|---|---|
| Subtítulo | "…sumando tus cuentas y el efectivo. La app lo compara…" | "Suma lo que tienes hoy en tus cuentas y en efectivo, **sin tarjetas de crédito ni ahorros**. La app lo compara con tus movimientos desde el último cuadre." |
| Pregunta | "¿Cuánto tienes hoy entre cuentas y efectivo?" | Se queda. Debajo, en gris: "Se suman: Bancolombia, Débito, Efectivo" (los métodos que entran), para que nadie sume la tarjeta |
| Nota bajo el grupo | "Último cuadre: $ 2.000.000" | "Último cuadre: $ 2.000.000 · 5 nov" (sin fecha no se entiende "desde cuándo") |
| Título del diálogo | "Cuadrar saldo" (repite el botón) | "¿Cuadrar con estos valores?" (la pregunta de Root va como título y sale del texto) |
| Fila 1 | "Se esperaba" | "Según tus movimientos" o se queda "Se esperaba" + subtítulo "desde el 5 nov". Root decide; la mesa prefiere el primero |
| Fila 2 | "Tienes" | "Tienes hoy" |
| Fila 3 | "Faltante − $1.000.000" en rojo / "Sobrante + $300.000" en verde | Se queda. El signo y la palabra ya dicen lo mismo que el color (bien para daltonismo) |
| Texto del diálogo | "Se creará un movimiento de − $1.000.000 que resta de lo disponible de tu quincena y del mes." | Faltante: "Se anota hoy un gasto de $1.000.000 («Ajuste de cuadre») en la Quincena del 10. Baja lo que te queda." Sobrante: "Se anota hoy un ingreso de $300.000 («Ajuste de cuadre») en la Quincena del 10. Sube lo que te queda." (decir gasto/ingreso y en qué quincena cae; sin "−" delante de un gasto, como en Movimientos) |
| Botón Guardar con faltante | Rojo (`tone: 'neg'`) | **Azul**, igual que con sobrante. `ConfirmSheet` dice "rojo solo para borrar" (revisión de diseño del 2026-11-10); el rojo aquí parece "eliminar". El rojo queda solo en la fila Faltante |
| Toast | "Cuadre guardado: − $1.000.000" | "Cuadre guardado: gasto de $1.000.000 anotado" · Deshacer (ya lo tiene) |
| Fila en Movimientos | "Ajuste de cuadre · Débito" (captura 5) | Sin método, o "Cuentas y efectivo". Nota guardada: "Se esperaba $2.000.000, tenías $1.000.000 (10 nov)", para entenderlo después |
| Textos | En el código, a mano | `reconcile.*` en `texts.es.ts` y `texts.en.ts` |

**Antes del diálogo, una sola condición extra** (no es otro botón, es
información): si hay **pendientes con fecha hasta hoy** en cuentas o
efectivo desde la marca, el diálogo los lista arriba de las filas:

> Antes de cuadrar: tienes pendiente **Salario $4.370.000** (5 nov). Si ya
> llegó, márcalo y la diferencia cambia. [Ya lo recibí]

Al marcar, se recalculan las filas sin cerrar el diálogo. Es la diferencia
entre un ajuste real y uno que duplica el salario. Con faltante, lo mismo
con gastos pendientes vencidos ("¿Ya salió?" → Ya lo pagué). Si al marcar
la diferencia queda en 0, el diálogo dice "Cuadra exacto" y Guardar solo
guarda la marca.

## 2. Riesgos de que el ajuste cuente en quincena y mes

| # | Riesgo | Sev. | Qué pasa | Mitigación |
|---|---|---|---|---|
| R1 | Pago de tarjeta | P0 | Doble conteo mensual (tabla de arriba) | En el total, la tarjeta no está ni en compras ni en el pago. Mientras no haya "pago de tarjeta desde la cuenta X", el subtítulo pide sumar **sin** tarjetas y el diálogo avisa si hubo pagos de tarjeta desde la marca: "Si pagaste la tarjeta, ese pago no es un gasto nuevo: no lo cuadres como faltante." Solución de fondo (otro lote): anotar el pago de la tarjeta como movimiento entre productos (`savingsOut`-like) que el total sí resta |
| R2 | Retiros a efectivo | P0 | Faltante falso = retiros | En el total, `isCashMove` es neutro (sale de la cuenta y entra al efectivo): **saltarlo** |
| R3 | Pendientes ya movidos (salario recibido, gasto ya cobrado) | P0 | Doble conteo (sobrante o faltante) | La lista "Antes de cuadrar" del punto 1 |
| R4 | Esperado negativo | P0 | Sobrante gigante → ingreso inflado (el caso de 1.22.0) | Si `expected < 0`: no ofrecer ajuste. El diálogo dice "Con lo marcado, tu saldo daría negativo, y eso no puede pasar…" y Guardar solo guarda el saldo como punto de partida (como el primer cuadre). Root decide si Guardar se desactiva o hace eso; la mesa prefiere lo segundo |
| R5 | Fecha del ajuste = hoy aunque el gasto fue la quincena pasada | P1 | La quincena actual paga lo de la anterior. Peor: un ajuste y su "deshacer" natural (salario marcado de más que llega la semana siguiente) caen en **periodos distintos**, y los dos meses quedan mal para siempre | Se acepta (decisión de Root). El texto dice en qué quincena cae. El "saldo a favor/en contra" que se arrastra lo compensa en la suma. Riesgo residual: Análisis por mes y "Quincena cerró: mira cómo te fue" no cuadran con "Te queda" de ese mes |
| R6 | "Te queda" negativo y "Hoy mejor no gastar" | P1 | Correcto si el faltante es real (captura 4: −$677.900). Si es falso (R1-R3), la app dice "no gastes" sin razón | Se arregla con R1-R3. Aviso extra si \|diferencia\| > 50 % de lo que tienes o > ingresos de la quincena: "Es un ajuste grande. Revisa el salario y el pago de la tarjeta antes de guardar." |
| R7 | "Puedes gastar hoy" | P2 | Bien hoy: el ajuste no es `everyday` (lo excluye `countsInAnalytics`), así que baja el resto de la quincena y se reparte entre los días, sin salir como "Hoy llevas $1.000.000" | **Mantener** `isReconcileAdjust` en `countsInAnalytics`. Si alguien lo quita, el ajuste se suma de vuelta a hoy y "Puedes gastar hoy" no baja. Test |
| R8 | Análisis y presupuestos | P2 | El ajuste no entra (sigue en `countsInAnalytics`). Análisis "Balance" y el cierre de quincena (`closing.ts`) dan otro número que "Te queda" | Se acepta: un ajuste no es gasto de una categoría. Una línea en el cierre/Análisis: "Ajustes de cuadre: −$1.000.000", para que la resta se vea |
| R9 | 4×1000 | P2 | Hoy no lo cobra (el GMF sale de las filas que cuentan en Análisis). Si el ajuste quedara en "Débito" y entrara en Análisis, cobraría 4×1000 sobre dinero que no se movió | Mantener fuera. Test de `gmfEstimate` con un ajuste |
| R10 | Cuenta asignada (`accounts[0]`) | P1 | Arbitrario: la captura 5 muestra "Débito". Si `accounts[0]` es efectivo, sube o baja "En la billetera" (`cashInWallet`); ensucia el gasto por método | `paymentMethodId: null`. El total lo cuenta igual por `isReconcileAdjust` (punto 4) |
| R11 | Movimientos sin método | P1 | Un gasto pagado sin método no entra al esperado, pero sí salió de la cuenta o la billetera: faltante falso | En el total, contar los pagados con `paymentMethodId: null` (si no son tarjeta, salieron de cuentas o efectivo) |
| R12 | Ahorros y bolsillos | P1 | `movedSince` resta "Ingresar" (gasto en Ahorro) pero salta "Sacar" (`savingsOut` en Ahorro): asimétrico. Si el usuario suma o no el bolsillo, el total cuadra mal | Con el subtítulo "sin ahorros": "Ingresar" resta y "Sacar" suma. Test de ida y vuelta |
| R13 | Ajuste editado | P3 | Si le cambian el concepto o le ponen categoría, deja de ser `isReconcileAdjust`: entra en Análisis y, si es de hoy, en "Hoy llevas" | Bajo: ya cuenta en "Te queda". Se acepta; `systemKind` en otro lote |
| R14 | Marcas viejas por cuenta de 1.24.0 | P2 | El prototipo usa la clave `total`. Las marcas por cuenta siguen ahí y `daysSinceReconcile` toma la más vieja: Ajustes dirá "Toca cuadrar" para siempre | Al guardar el primer total, borrar las marcas por cuenta. `daysSinceReconcile` solo lee `total` |
| R15 | Saldo negativo escrito | P3 | `parseMoney` acepta "-" | No aceptar negativos en el total |
| R16 | Moneda extranjera | P3 | Una fila en USD con `amount` en otra moneda movería el total | Verificar que el total use el monto en moneda principal; test |

## 3. Multi-dispositivo: ¿sincronizar la marca ahora?

**database.** El ajuste es un movimiento normal y se sincroniza. La marca
no. Con el ajuste dentro del total (punto 4), un segundo dispositivo con
la **misma** marca llega al mismo esperado (marca vieja + movimientos +
ajuste = lo que escribiste + lo de después). El problema aparece cuando
las marcas son **distintas**:

- iPhone cuadra (marca nueva); la web tiene la marca de hace un mes, o
  ninguna. La web muestra otro "Se esperaba" y puede crear un segundo
  ajuste. Root usa los dos.
- Cuadrar en los dos sin conexión crea dos ajustes por la misma diferencia:
  "Te queda" baja el doble.
- Safari borra `localStorage`: el primer cuadre vuelve a ser "punto de
  partida" sin aviso.

Antes no dolía (la marca solo movía el cuadre). **Ahora mueve "Te queda"**,
así que una marca distinta en cada dispositivo produce ajustes reales.

**Recomendación: sincronizar en el mismo lote, después del arreglo del
total.** Es barato y ya hay patrón:

- Migración aditiva `0054_reconcile_mark.sql`:
  `alter table public.settings add column if not exists reconcile_mark jsonb`
  con `check` de tamaño (como `pay_accounts` en 0036). Sin tabla nueva y sin
  RLS nueva: `settings` ya es por `user_id`.
- `Settings.reconcileMark?: { date, at, balance }` local en Dexie (migra
  `localStorage` `stepup.reconcile.total` la primera vez), mapper en
  `data/supabase/mappers.ts`, `chooseSettings` como hoy.
- Riesgo de "el más nuevo gana" en `settings`: cambiar el tema en un
  dispositivo con la marca vieja la pisa. Mitigación: al elegir, quedarse
  con la `reconcileMark` de `at` más reciente sin importar `updatedAt` de la
  fila (una línea en `chooseSettings` + test).
- Defensa extra contra el doble ajuste: si existe un `isReconcileAdjust`
  con `createdAt` posterior a la marca local, no abrir el diálogo; pedir
  sincronizar primero ("Hay un cuadre más reciente en otro dispositivo").

Si Root prefiere no tocar Supabase ahora: entonces **solo** la defensa
extra en este lote, y la columna en el siguiente, antes de que Root use el
cuadre en la web. Sin una de las dos, la mesa no recomienda publicarlo.

## 4. Cambios mínimos antes de construir y casos de prueba

### Cambios (en orden)

1. **Función de dominio `expectedTotal(txs, accountIds, mark, today)`** en
   `domain/reconcile/reconcile.ts` (pura, con tests), no `reduce` en la
   pantalla. Cuenta una fila si: `status === 'paid'`, fecha entre la marca
   y hoy (con la regla `at` de hoy), y su método es cuenta o efectivo **o
   null**. Salta: métodos tarjeta, `isCashMove` (neutro), filas de
   `CARD_REST_PREFIX`. Suma "Sacar" de ahorro y resta "Ingresar". Cuenta
   los `isReconcileAdjust` (también de otro dispositivo).
2. **Pendientes antes de cuadrar**: lista dentro del diálogo, por signo,
   con Ya lo recibí / Ya lo pagué y recálculo.
3. **Esperado negativo**: sin ajuste; Guardar solo guarda la marca.
4. **Ajuste**: `paymentMethodId: null`, `categoryId: null`, concepto
   `t('reconcile.concept')`, nota con esperado/real/fecha. Guardar el
   movimiento **antes** de `writeMark`, con `createdAt <= mark.at`.
5. **Revertir 1.22.1 solo en** `balance.ts` y `available.ts` (lo hace el
   prototipo). **No** tocar `countsInAnalytics` (R7, R8, R9).
6. **Marcas**: clave única, borrar las de cuenta, `daysSinceReconcile`
   sobre esa. Sincronización (punto 3).
7. Copy de la tabla del punto 1 en es/en; `tone: 'q10'` en el diálogo.
8. `CHANGELOG.md` + MINOR (cambia qué cuenta en "Te queda"; no es MAJOR:
   ningún dato se rompe). La entrada debe decir que los ajustes viejos de
   1.22.x **vuelven a contar** en su quincena: Root tiene dos (+$3.018.536 y
   +$100.000). **Bórralos antes de actualizar**, o "Te queda" de noviembre
   sube $3,1 M otra vez.

### Casos de prueba

Unit (`reconcile.test.ts`, `balance.test.ts`, `available.test.ts`,
`today.test.ts`, `gmf.test.ts`):

1. Sin marca: guarda, no hay diálogo ni movimiento.
2. Diferencia 0: guarda la marca, sin movimiento.
3. Faltante: gasto "Ajuste de cuadre", baja quincena y mes por el monto.
4. Sobrante: ingreso, sube quincena y mes.
5. Retiro a efectivo desde la marca: diferencia 0 (no faltante).
6. Gasto en tarjeta y su pago: el total no cambia por la compra.
7. Gasto pagado sin método: entra en el esperado.
8. Ingresar y sacar de ahorro: ida y vuelta da 0.
9. Esperado negativo: no hay ajuste.
10. Ajuste de otro dispositivo (sin `adjustId`) con la misma marca vieja:
    esperado = lo que se escribió allá + lo de después; no hay segundo
    ajuste.
11. "Puedes gastar hoy": un faltante de hoy baja `perDay` y no entra en
    `spentToday`.
12. Ajuste en un método débito: `gmfEstimate` no cambia.
13. Análisis y presupuestos no lo cuentan; `closing.ts` igual.
14. `chooseSettings`: gana la marca de `at` más reciente.

E2E (actualizar la del cuadre, no borrar):

15. Faltante → diálogo con las tres filas y texto de quincena → Guardar →
    Inicio baja "Te queda" en el monto, Movimientos muestra el ajuste sin
    método.
16. Sobrante con salario pendiente → el diálogo lo lista → Ya lo recibí →
    diferencia 0 → no se crea ajuste.
17. Cancelar → nada cambia (ni marca ni movimientos).
18. Deshacer del toast → se borra el ajuste y vuelve la marca anterior.
19. Inglés: el ajuste creado en español sigue reconocido.
20. Dos navegadores (como la e2e 28): cuadra en uno, el otro ve la misma
    marca y no ofrece otro ajuste.

## Riesgos (risk-analyst)

| # | Riesgo | Impacto | Prob. | Mitigación |
|---|---|---|---|---|
| 1 | Doble conteo por tarjeta, retiros o pendientes (R1-R3) | Alto | **Alta** (Root tiene tarjeta, retiros y salario pendiente) | Cambios 1 y 2. Bloqueante |
| 2 | Los dos ajustes viejos de Root vuelven a contar | Alto | Cierta | Borrarlos antes de actualizar; CHANGELOG lo dice |
| 3 | Doble ajuste entre iPhone y web | Alto | Media | Punto 3 |
| 4 | Esperado negativo crea ingreso gigante | Alto | Media | Cambio 3 |
| 5 | Meses pasados quedan mal (fecha = hoy) | Medio | Media | Aceptado por Root; texto con la quincena; línea "Ajustes de cuadre" en el cierre |
| 6 | Usuario guarda sin leer y "Te queda" se va a negativo | Medio | Media | Aviso de ajuste grande; Deshacer; el ajuste se puede borrar |

Pre-mortem (3 meses): "cada vez que cuadro me baja un millón y no gasté
nada". Señal temprana: ajustes faltantes de monto parecido cada mes (es el
pago de la tarjeta). Se puede medir en local: dos faltantes seguidos con
menos de 10 % de diferencia entre ellos → sugerir "¿Pagaste la tarjeta?".

## Recomendación

**Construir, sí, pero no el prototipo tal cual.** Orden:

1. **Lote A (MINOR, bloqueante):** `expectedTotal` en dominio (tarjeta,
   retiros, sin método, ahorros, ajustes) + pendientes dentro del diálogo +
   esperado negativo + ajuste sin método + revertir 1.22.1 solo en
   `balance.ts`/`available.ts` + copy es/en + tests 1-19. Antes de
   actualizar, Root borra sus dos ajustes viejos.
2. **Mismo lote o el siguiente, antes de usarlo en dos dispositivos:**
   `settings.reconcile_mark` (migración aditiva) + test 20. Mínimo, la
   defensa de "hay un cuadre más reciente".
3. **Después (opcional):** pago de tarjeta como movimiento entre productos,
   para que el faltante de la tarjeta deje de existir de raíz.
