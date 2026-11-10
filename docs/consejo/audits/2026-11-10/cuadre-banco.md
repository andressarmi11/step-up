---
proyecto: step-up
fecha: 2026-11-10
tipo: audit
expertos: [finanzas-personales, ui-ux-design, frontend, testing-qa, risk-analyst]
alcance: Cuadre con el banco (1.22.1)
tags: [audit, cuadre, reconcile]
---

# Consejo 2026-11-10: Cuadre con el banco

Root pidió esta revisión y dio el OK a los expertos. Se leyeron
`graphify-out/GRAPH_REPORT.md` (no tiene nodos del cuadre: el módulo es
pequeño y se leyó directo), `src/domain/reconcile/reconcile.ts` y su test,
`src/features/reconcile/ReconcileScreen.tsx` y `marks.ts`,
`isReconcileAdjust` y `countsInAnalytics` en `src/domain/types.ts`,
`src/domain/totals/cashWallet.ts`, `gmf.ts`, los textos `reconcile.*` y la
e2e 75. No se cambió código.

## Caso

Root escribió lo que tenía hoy: Bancolombia $134.428 y Efectivo $50.000.

- Bancolombia: último cuadre el 5 nov con $466.955. Desde entonces, lo marcado
  como **pagado** en Bancolombia suma unos $3.351.063 más de salidas que de
  entradas, así que la app "esperaba" −$2.884.108. El salario de $4.370.000
  sigue **pendiente**, así que no entra en la cuenta. Diferencia: +$3.018.536.
  La app la anotó como ingreso "Ajuste de cuadre".
- Efectivo: la app esperaba −$50.000 y anotó un ajuste de +$100.000.
- Los dos ajustes subieron "Restante" y "Te queda" en $3,1 millones. Se
  corrigió en 1.22.1 (`isReconcileAdjust`: el ajuste no cuenta en el periodo,
  Análisis ni presupuestos).

Postura de Root: "si le doy exactamente lo que tengo en ese momento, esa es
la verdad con la que debe quedarse; la app no debió tomar otros valores ni
inventar nada". También dijo que no entiende qué es el cuadre.

## Hallazgos

| # | Experto | Sev. | Hallazgo |
|---|---|---|---|
| CB-1 | finanzas-personales | P0 | La app aceptó un saldo esperado **negativo** en una cuenta de ahorros y en efectivo sin avisar. Eso no puede pasar: es la señal de que los datos están incompletos, no de que el banco tenga plata de más. |
| CB-2 | finanzas-personales | P1 | Desde 1.22.1 el ajuste ya no cuenta en nada que Root vea como dinero (periodo, Análisis, presupuestos). Su único efecto real es el cuadre siguiente, y ahí ya lo salta por `adjustId`. El movimiento quedó como una fila que no hace nada, salvo en efectivo (CB-6). |
| CB-3 | ui-ux-design | P1 | La pantalla no explica qué es el cuadre ni de dónde sale "La app calculaba". El usuario ve un número que no reconoce (y negativo) y un botón que crea un movimiento sin pedir confirmación. Solo se deshace con el toast. |
| CB-4 | frontend / risk | P1 | Las marcas viven en `localStorage` por dispositivo y el ajuste se sincroniza como movimiento. En otro dispositivo con una marca más vieja, `movedSince` no conoce el `adjustId` y cuenta el ajuste como ingreso real: el segundo cuadre crea otro ajuste que corrige al primero. |
| CB-5 | frontend | P2 | El ajuste se reconoce por el **concepto** ("Ajuste de cuadre"/"Reconcile adjustment") y la falta de categoría. Si el usuario lo edita (le pone categoría o cambia el texto), vuelve a contar como ingreso en la quincena. Si alguien anota a mano un ingreso con ese nombre, desaparece de los totales sin aviso. |
| CB-6 | finanzas-personales | P2 | En efectivo hay dos números para lo mismo: "En la billetera" (`cashInWallet`, desde el primer retiro) y el cuadre (desde la marca). `cashInWallet` **sí** suma el ajuste de +$100.000, así que hoy la billetera muestra $100.000 más de lo que calcularía sin él. Los dos modelos no se hablan. |
| CB-7 | testing-qa | P2 | Los tests cubren el cálculo, pero no esperado negativo, ingreso pendiente, ajuste en otro dispositivo ni ajuste editado. La e2e 75 da por bueno anotar el ajuste. |
| CB-8 | risk-analyst | P3 | `CHANGELOG.md` no tiene las entradas de 1.22.0 ni de 1.22.1 de noviembre, y ya tiene de 1.22.0 a 1.28.0 del 2026-10. La próxima MINOR debería ser **1.29.0** para no repetir números (ya se señaló en `06-risk-analyst.md`, riesgo 10). |

## Pregunta 1: ¿movimiento de ajuste o nuevo punto de partida?

**finanzas-personales.** En contabilidad, el ajuste sirve para que el libro
cuadre con el banco cuando el libro **es** el saldo. Step Up no lleva saldo
de cuentas: lleva gastos e ingresos por quincena. Para Root, un ajuste es
dinero inventado, y desde 1.22.1 tampoco cuenta en nada. La postura de Root
coincide con cómo funcionan las apps de presupuesto por sobres para personas
(el saldo real manda; la diferencia se explica, no se registra como ingreso).

Opciones (decide Root):

- **A. Solo punto de partida (sin movimientos).** "Cuadrar" guarda el saldo
  real como nueva marca y no crea nada en Movimientos. La diferencia se
  muestra antes como explicación ("faltan por marcar…"). Lo que escribiste
  es la verdad; la app no inventa nada. Se pierde el historial de
  desfases, que hoy nadie usa.
- **B. Ajuste opcional y explícito.** Igual que A, con un segundo botón
  "Anotar la diferencia como ajuste" y una confirmación. Sirve a quien sí
  quiere el rastro. Es más complejo y mantiene CB-4 y CB-5.
- **C. Como hoy (ajuste automático).** Ya mitigado por 1.22.1, pero va en
  contra de lo que Root dijo, y CB-1, CB-4 y CB-5 siguen abiertos.

**Recomendación de la mesa: A.** Es lo que Root pidió, borra CB-4 y CB-5 de
raíz (sin ajuste no hay nada que sincronizar ni que reconocer por concepto)
y simplifica el código: `square` deja de llamar a `saveTransaction`.

## Pregunta 2: ingresos pendientes y gastos marcados antes de tiempo

El esperado solo suma lo **pagado**. Con el salario pendiente, la app dio por
hecho que salieron $3,35 M sin que entrara nada. Desde $466.955 eso es
imposible, así que hay datos que faltan: un ingreso que llegó y no se marcó,
o gastos marcados como pagados en Bancolombia que salieron por otro medio o
que todavía no se cobran. La mesa no puede saber cuál; solo Root lo ve en su
lista.

Propuesta (vale para A y B):

1. **Esperado negativo en cuenta o efectivo = no se compara.** Si
   `expected < 0` en un método que no es tarjeta, la vista previa no muestra
   "ajuste" y sí este aviso (texto abajo). Con A, el botón igual guarda el
   saldo real como nuevo punto de partida.
2. **Mostrar lo que explica la diferencia, sin decidir por el usuario.**
   Debajo del campo, una lista corta de ese método desde el último cuadre
   hasta hoy:
   - Ingresos **pendientes** con fecha hasta hoy (el salario), con "Ya lo
     recibí" (lo marca pagado; no toca el monto).
   - Gastos **pagados** más grandes en ese método, para revisar si de verdad
     salieron de ahí.
   La vista previa se recalcula sola al marcar. Nada se cambia sin un toque
   del usuario.
3. **No adivinar.** La app no marca el salario como recibido ni suma
   pendientes al esperado: sería otra forma de inventar.

## Pregunta 3: textos en lenguaje simple (es)

Subtítulo de la pantalla (`reconcile.subtitle`, opción A):
> Escribe cuánto tienes hoy en cada cuenta o en efectivo, tal como lo ves en
> el banco o en la billetera. La app se queda con ese número como punto de
> partida. No crea movimientos ni cambia tu quincena.

Ayuda corta, plegable ("¿Qué es cuadrar?"):
> Cuadrar es comparar lo que anotaste con lo que de verdad tienes. Si no
> coincide, casi siempre es porque algo falta por anotar o por marcar como
> pagado o recibido. Hazlo cuando quieras; una vez al mes basta.

Vista previa con diferencia (`reconcile.preview`, A):
> Según lo que marcaste como pagado desde el {date}, tendrías {expected}.
> Tienes {real}: hay {diff} de diferencia. Puede que falte marcar algo.

Esperado negativo (nuevo):
> Con lo que está marcado, tu saldo daría negativo, y eso no puede pasar.
> Seguramente hay un ingreso que ya llegó y no marcaste, o un gasto marcado
> como pagado que aún no sale de esta cuenta.

Lista de pendientes (nuevo): título `Falta por marcar en {name}`, acción
`Ya lo recibí` / `Ya lo pagué`.

Botón: `Guardar saldo de hoy` (en vez de "Cuadrar", que Root no entiende).

Toast tras guardar (A):
> Listo: {name} queda en {amount} desde hoy.

Primera vez (`reconcile.never`):
> Aún no has guardado un saldo aquí.

Fila en Ajustes: mantener el título "Cuadre con el banco" con la línea
"Tu saldo real, sin ajustes" o renombrar a **"Saldo real de mis cuentas"**
(decide Root; ui-ux recomienda renombrar).

Los textos en inglés van en `texts.en.ts` con el mismo sentido.

## Pregunta 4: riesgos de datos y sincronización

| # | Riesgo | Impacto | Prob. | Mitigación |
|---|---|---|---|---|
| 1 | Doble ajuste entre dispositivos (CB-4) | Alto | Media (Root usa iPhone y web) | Opción A lo elimina. Si se queda B/C: `movedSince` debe saltar todo `isReconcileAdjust`, no solo el `adjustId` local |
| 2 | Ajuste editado vuelve a contar como ingreso (CB-5) | Alto | Baja | A lo elimina. Con B/C: marcar el ajuste con un campo propio (`systemKind`), con columna en Supabase (migración aditiva, MINOR) |
| 3 | Los dos ajustes que Root ya tiene (+$3.018.536 y +$100.000) | Medio | Cierta | No borrarlos de forma automática (son filas sincronizadas; borrar en lote con lápidas es justo el tipo de cambio que falló en QA-1). Root los borra a mano desde Movimientos, o un botón de una sola vez en la pantalla del cuadre: "Quitar ajustes viejos (2)", con confirmación. Decide Root |
| 4 | "En la billetera" incluye el +$100.000 (CB-6) | Medio | Cierta | Con A: `cashInWallet` parte de la última marca de efectivo si existe (marca + movimientos desde entonces). Así la billetera muestra lo que Root escribió |
| 5 | Marca perdida (Safari borra datos, modo privado, otro dispositivo) | Bajo con A | Media | Con A solo se pierde el punto de partida: el próximo cuadre vuelve a empezar. Sincronizar las marcas no hace falta para la primera entrega |
| 6 | Marcar "Ya lo recibí" desde el cuadre cambia la quincena | Medio | Media | Es el comportamiento correcto (el salario sí llegó), pero el toast lo dice: "Salario marcado como recibido". Con Deshacer |
| 7 | Root sigue sin entender el cuadre y deja de usarlo | Bajo | Media | Textos de la pregunta 3; "Toca cuadrar" a los 30 días solo como sugerencia, sin alarma |

Pre-mortem (6 meses): "la app me dice que tengo $3 millones que no tengo".
Señal temprana: cualquier fila "Ajuste de cuadre" con monto mayor que el
saldo real. Con A no puede repetirse.

## Pregunta 5: plan por lotes

Versiones pensadas para no repetir números del CHANGELOG (CB-8). Si Root
prefiere seguir desde 1.22.1, serían 1.22.2 / 1.23.0 / 1.24.0, pero esos
números ya existen del 2026-10.

**Lote 1, PATCH (1.22.2 o el siguiente libre): parar el daño, sin decidir A/B.**
- `reconcile()`: con esperado negativo en cuenta o efectivo, la vista previa
  muestra el aviso y **no se anota ajuste**. Se guarda solo la marca.
- `movedSince` salta cualquier `isReconcileAdjust` (cierra CB-4 aunque se
  quede C).
- Confirmación antes de anotar un ajuste mayor que el saldo real.
- Tests: esperado negativo, ajuste de otro dispositivo sin `adjustId`.
- Agregar al CHANGELOG las entradas que faltan de 1.22.0 y 1.22.1.

**Lote 2, MINOR (1.29.0 sugerido): opción A + explicación.** Requiere la
decisión de Root.
- `square` deja de crear movimientos: solo guarda la marca.
- Lista "Falta por marcar en {name}" con "Ya lo recibí"/"Ya lo pagué".
- Textos de la pregunta 3 (es/en), botón "Guardar saldo de hoy", ayuda
  "¿Qué es cuadrar?".
- `cashInWallet` parte de la última marca de efectivo.
- Ajustes viejos: botón de una sola vez "Quitar ajustes viejos" con
  confirmación, o nada y Root los borra a mano (decide Root).
- `isReconcileAdjust` se queda para los ajustes ya sincronizados de otros
  usuarios/dispositivos (no borrar).
- e2e 75: cambiar "el siguiente anota el ajuste" por "el siguiente guarda el
  saldo y no crea movimientos" + caso con salario pendiente. No se borra la
  e2e; se actualiza su expectativa, como pide `CLAUDE.md`.
- `graphify update .`.

**Lote 3, MINOR opcional (1.30.0): "Saldo hoy" en Métodos de pago.** Marca
+ movimientos pagados desde entonces, como dato informativo en la tarjeta de
cada cuenta. Solo si Root lo quiere; el lote 2 no lo necesita.

No hace falta MAJOR: no cambia el esquema ni rompe la sincronización (con A,
el cambio es dejar de escribir filas).

## Decisiones para Root

1. ¿A (solo punto de partida), B (ajuste opcional) o C (como hoy)? La mesa
   recomienda A.
2. Los dos ajustes que ya tienes: ¿los borras tú a mano, o la app ofrece un
   botón de una sola vez?
3. ¿Renombrar "Cuadre con el banco" a "Saldo real de mis cuentas"?
4. Versión: ¿1.29.0 para no repetir números del CHANGELOG, o seguir 1.23.0?
5. Revisa en Movimientos lo pagado en Bancolombia desde el 5 nov: hay unos
   $3,35 M de salidas netas marcadas como pagadas en esa cuenta, lo que no
   cuadra con $466.955 de saldo sin ningún ingreso. Algo está marcado en el
   método o en el estado equivocado; la app no puede saber cuál.
