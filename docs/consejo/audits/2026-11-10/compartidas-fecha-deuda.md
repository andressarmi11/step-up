---
tags: [consejo, step-up, audit, compartidas]
fecha: 2026-11-10
expertos: [finanzas-personales, ui-ux-design, frontend, risk-analyst]
version: 1.26.2 (con el cambio "Le deberás" sin subir en el árbol)
---

# Mesa corta: en qué fecha cae lo que se debe con una cuenta compartida

Código revisado: `src/domain/shared/effect.ts` (`drafts`, `upcoming`, `settle`,
`money`, `reconcileShared`), `src/data/sync/shared.ts` (ctx: `monthOf` con
`displayMonthOf` + `payDaysOf`), `src/domain/period/display.ts`,
`src/domain/period/resolve.ts`, `docs/COMPARTIDAS.md`.

## El caso
"Muxi Org", 3 personas, todo en USD con tasa fija, simplificar deudas activado.
Root cobra el 10 y el 25; su mes "Nov" va del 10 Nov al 9 Dic. El grupo se paga
todo el día 10. El 10 Nov quedó al día (Saldos: nada pendiente de Root).
Inicio muestra "Le debes a Muxi Org US$4.04" pendiente el 17 Nov, y eso resta del
"Puedes gastar hoy" de la quincena del 10–24 Nov. Sale solo de copias que todavía
no llegan (`ahead`): +19.33 +3.33 −20 −2.04 −4.66 = −4.04.

Causa: la fila del mes lleva `date: m.last` (último día con gasto, real o copia)
y `resolveChargePeriod` la pone en la quincena de esa fecha. El monto está bien:
la fecha no.

## 1. Fecha de la fila (A / B / C)

**finanzas-personales.** Una deuda con el grupo es plata que sale el día en que
se salda, no el día del último gasto. Las filas propias de Root (Sentry y Railway,
monto completo) ya salen de su quincena el 17 Nov, que es cuando la tarjeta cobra:
eso es correcto y no cambia. Lo que no está bien es cobrarle además la
compensación neta (−4.04) en esa misma quincena, cuando el grupo la paga el 10 Dic.
- A (hoy): la fecha cambia sola cada vez que alguien anota un gasto más tarde, y
  la fila salta de quincena. No sirve para un grupo que se paga en una fecha fija.
- B (primer día de pago del usuario tras cerrar su mes de ciclo): para Root da
  10 Dic, lo mismo que C. Sin migración. Pero supone que todos los grupos se
  saldan cuando cobra el usuario: para un viaje que se salda al volver, o para
  alguien que cobra el 15/30 en un grupo que se paga el 10, la fecha queda mal.
- C (día en que se salda, guardado en la cuenta): es lo que de verdad pasa. El
  día es del grupo (todos pagan el 10, cobre cada uno cuando cobre), así que el
  lugar natural es `shared_groups`, no los ajustes locales.

**risk-analyst (adelantado).** Con C hay una trampa. Hoy los meses se agrupan por
el ciclo **del usuario** (`monthOf`). Si alguien cobra el 15 y el grupo se salda
el 10, lo gastado del 10 al 14 queda en un mes del usuario pero se paga en otro
10. Hacer bien C es agrupar por el ciclo del grupo (del 10 al 9) cuando la
cuenta tiene día de saldar. Eso cambia los meses y por tanto los ids
(`monthTxId` lleva el mes): se borran y se reescriben las filas del mes de esos
grupos. Riesgo bajo si solo afecta a cuentas con el día puesto (es opcional),
pero se pierde un "pagado" marcado a mano en una fila del mes.

**Postura de la mesa:** C como dato opcional del grupo (`settle_day` nulo = A,
el comportamiento de hoy, para grupos que se pagan cuando sea). B queda como
alternativa rápida y sin migración que soluciona el caso de Root pero
generaliza mal. **Root decide** entre:
- C completo (migración aditiva + agrupar por ciclo del grupo), o
- C sin reagrupar (solo cambia la fecha: el día de saldar después de que cierra
  el mes del usuario; ids estables, impreciso si los ciclos no coinciden), o
- B ya, y C después.

También debe decidir **qué pasa con un gasto del mismo día 10**: ¿entra en lo que
se paga ese día o en lo del 10 siguiente? La mesa sugiere el siguiente, porque
"el 10 quedamos al día" implica que lo del 10 ya es del ciclo nuevo.

## 2. ¿Qué quincena afecta?
**finanzas-personales + frontend.** La que contiene la fecha en que se salda. No hace falta
lógica nueva: si la fila lleva esa fecha, `resolveChargePeriod` la pone en la
quincena del 10 Dic y "Puedes gastar hoy"/"Restante" del 10–24 Nov dejan de
contarla. La quincena actual sigue cargando los gastos propios completos (salida
real de caja) sin el reembolso que llega el 10 Dic. Es más conservador y es lo
que pasa con la plata.
Nota: una fila del 10 Dic cae en el mes "Dic" de Root (Movimientos e Inicio del
mes), aunque su id diga 2026-11. Hay que aceptarlo y explicarlo en la nota
("Gastos del 10 Nov al 9 Dic").

## 3. "Le deberás"
**ui-ux-design.** Sí, se mantiene para lo que es **solo** previsión (ningún
movimiento real en ese mes). Evita que Inicio diga una deuda que Saldos no
muestra. Con C la fecha ya está en el futuro y el tiempo verbal acompaña.
Queda abierto el **mes mixto** (algo real + copias): hoy dice "Le debes" con un
monto mayor que el de Saldos. La mesa propone mostrar en la nota cuánto es
previsto ("incluye US$X previstos"), sin partir la fila. **Root decide** si
aprueba "Le deberás" (cambio preparado, sin subir) y si quiere la nota del mes
mixto.

## 4. Riesgos de dinero (risk-analyst)
| Riesgo | Qué puede pasar | Cómo cubrirlo |
|---|---|---|
| Doble conteo | Cambiar la fecha no cambia los montos; los ids siguen por mes y moneda. Con C reagrupado cambian los ids: si `del` no borra los ids viejos, sale dos veces. | Test: la suma de las filas del mes reales == neto de Saldos, antes y después; reconcile con filas viejas deja una sola por mes. |
| Filas que cambian de quincena | Con A pasa con cada gasto nuevo. Con B/C la fecha es fija por ciclo. | Test: agregar un gasto el último día del ciclo no mueve la fecha. |
| Pagos que ya saldaron | `settle` paga los meses más viejos primero. La fila del ciclo Oct (fechada el 10 Nov) desaparece con el pago del 10 Nov. Pagar por adelantado cae en el mes más nuevo. | Test del caso de Root: pago del 10 Nov → sin fila Oct; fila Nov = −4.04 previsto el 10 Dic. |
| Pago antes del día de saldar | Si Santiago paga el 5 Dic, la fila baja y el pago queda en su fecha; bien. | Test: pago parcial antes del día. |
| Simplificar deudas | No toca `drafts` (es el neto contra la cuenta). Saldos puede decir "nada que ver contigo" y la fila del mes seguir con previsión: es coherente solo si dice "deberás". | Test con simplify on/off: mismas filas. |
| Una moneda (USD tasa fija) | `money()` sigue la tasa de mercado USD→COP hasta la fecha de la fila. Pasar la fecha al 10 Dic la deja flotando más tiempo, lo cual es correcto: se paga ese día. Los centavos van por `convRunning`. | Test: al cambiar solo la fecha no se recalcula una tasa ya fija. |
| `payDayShift` (hábil) | El "primer día de pago" de B debe usar los días corridos (`payDaysOf`). | Test con 10 Dic en domingo. |
| `quincenaKey` puesto a mano | Si el usuario movió la fila del mes, su elección gana (`resolve.ts`) y la fecha nueva no la mueve. | Documentarlo; no tocarlo. |
| Salir de la cuenta | `projected()` ya borra las filas del mes. | Sin cambios. |
| Migración (C) | Columna nueva nula. Los clientes viejos la ignoran y siguen con A. | Que sea aditiva; que la RPC compruebe que es miembro (como `shared_set_simplify`). |

## Recomendación concreta
1. Arreglar el caso de Root sin migración (PATCH): la fila del mes lleva como fecha el
   **primer día de ciclo después de cerrar el mes** (B), inyectado por ctx
   (`dueOf(month)`). Si no se pasa, se usa `m.last` y los tests de hoy no cambian.
2. Si Root lo aprueba, en un PR aparte (MINOR): `settle_day` opcional por cuenta (C) para
   grupos cuyo día no coincide con el pago del usuario, y "cuando sea" (nulo)
   para viajes. Con día puesto, agrupar por el ciclo del grupo.
3. Mantener "Le deberás" solo para meses que son pura previsión.

## Lista mínima de cambios (paso 1)
- `src/domain/shared/effect.ts`: `EffectContext.dueOf?: (month) => ISODate`; en
  el push de la fila del mes, `date: ctx.dueOf?.(month) ?? m.last`.
- `src/data/sync/shared.ts`: `dueOf` = fin de `periodMonthSpan(periodMonthOfDisplay(...))` + 1 día, con `payDaysOf(settings)`.
- `src/domain/shared/effect.test.ts`: caso Muxi Org (fecha 10 Dic, −4.04,
  "Le deberás"), pago del 10 Nov salda el ciclo Oct, la fecha no se mueve con
  un gasto nuevo, simplify on/off, día corrido, tasa fija sin recalcular.
- Test de totales: la fila del 10 Dic no entra en el disponible de 10–24 Nov.
- e2e `56-shared-accounts.spec.ts`: la fila sale en la quincena del 10 Dic.
- Texto de la nota del mes (es/en) con el rango del ciclo; `docs/COMPARTIDAS.md`;
  CHANGELOG + versión; `graphify update .`.
- Paso 2 (C): migración 0055 `shared_groups.settle_day smallint null check 1..31`,
  RPC `shared_set_settle_day`, snapshot, `supabase/shared.ts`, selector en la
  cuenta, fake backend del e2e, textos es/en.

## Lo que decide Root
1. A, B o C (y con C: ¿reagrupar por el ciclo del grupo o solo cambiar la fecha?).
2. Si un gasto del mismo día 10 entra en ese pago o en el siguiente.
3. Si aprueba "Le deberás" y la nota para el mes mixto.
4. Si el día de saldar es de la cuenta (todos) o ajuste personal de cada uno
   (la mesa recomienda la cuenta).
