---
proyecto: step-up
fecha: 2026-11-10
tipo: audit
expertos: [finanzas-personales, product-strategy, ui-ux-design, content-copywriting, database, risk-analyst]
alcance: Cuadre con el banco 1.24.0, qué hacer con la diferencia
tags: [audit, cuadre, reconcile, inicio]
---

# Consejo 2026-11-10 (2): la diferencia del cuadre

Mesa focalizada pedida por Root (sin esperar OK). Se leyeron
`graphify-out/GRAPH_REPORT.md`, `cuadre-banco.md` (misma fecha),
`src/features/reconcile/ReconcileScreen.tsx`, `marks.ts`,
`src/domain/reconcile/reconcile.ts`, `src/domain/period/balance.ts`,
`src/domain/totals/cashWallet.ts`, `isReconcileAdjust` en
`src/domain/types.ts` y los textos `home.*` / `reconcile.*`. No se cambió
código.

## Caso de Root

La app esperaba $2.000.000 en Bancolombia el 17 nov (último saldo guardado +
lo pagado desde entonces). Root tiene $1.000.000 y guarda ese saldo.

Hoy (1.24.0) pasa esto:

- El cuadre dice "La app tenía $2.000.000. Desde hoy cuenta $1.000.000." y
  guarda la marca. No hay más.
- La lista "Falta por marcar" muestra **ingresos pendientes**. En este caso no
  sirve: un ingreso sin marcar explica tener **más** de lo esperado, no menos.
- Inicio sigue igual. "Te queda" sale de `calculatePeriodBalance`: ingresos
  menos gastos del periodo, **pagados y pendientes**, sin mirar cuentas. El
  millón que falta no aparece en ningún lado salvo en el cuadre.

## Punto de partida: qué significa "Te queda"

**finanzas-personales.** "Te queda" no es un saldo, es el **plan**: lo que
sobra del mes si todo lo anotado pasa. El saldo del banco es otra cosa. Una
diferencia de −$1M puede venir de cuatro lugares, y solo uno cambia el plan:

| Causa | ¿"Te queda" está mal? |
|---|---|
| a. Gastos reales que no se anotaron | **Sí**, sobra $1M de más |
| b. Ingreso marcado como recibido que aún no llega | No (llegará), pero hoy hay menos efectivo |
| c. Gasto anotado en otro método, o pendiente y ya cobrado | No para el mes; sí para esa cuenta |
| d. Saldo guardado antes estaba mal o había plata de meses anteriores | No |

La app no puede saber cuál es. Corregir "Te queda" sola sería inventar (lo
mismo que Root rechazó con el ajuste). Mostrar el saldo como "Disponible"
mezcla dos números que miden cosas distintas. **Solo el usuario puede decir
"fue gasto"**, y entonces sí debe bajar la quincena.

## Recomendación única (pasos de UI)

### 1. Cuadre: mostrar la diferencia y preguntar qué fue

Al escribir $1.000.000, en lugar de la línea actual:

> **Te faltan $1.000.000**
> Según lo que marcaste desde el 5 nov, tendrías $2.000.000. Tienes
> $1.000.000.

Debajo, tres botones (en este orden):

1. **`Fue un gasto que no anoté`**: abre la hoja de Nuevo movimiento ya
   llena: gasto, $1.000.000, Bancolombia, hoy, pagado, concepto
   "Gasto sin anotar", categoría vacía (opcional). El usuario la confirma
   con el botón normal de la hoja. Al guardar, se guarda también el saldo.
   Si cierra la hoja, no pasa nada.
2. **`Revisar lo marcado`**: despliega la lista que explica una diferencia
   **negativa** (ver paso 2).
3. **`Guardar solo el saldo`** (secundario): como hoy. La diferencia queda
   "sin explicar" y se avisa en Inicio (paso 3).

Con diferencia **positiva** (tienes más) no se ofrece "gasto": se muestra
"Tienes {diff} más de lo que calcula la app", la lista actual de ingresos
pendientes ("Ya lo recibí") y el botón `Guardar saldo de hoy`. No se ofrece
anotar ingreso automático: casi siempre es un ingreso pendiente ya anotado.

Diferencia cero: "Cuadra exacto con la app" (sin cambios).

### 2. "Falta por marcar" según el signo, y por cuenta

- Diferencia **negativa**: gastos **pendientes** de esa cuenta con fecha
  hasta hoy ("¿Ya salió?" → `Ya lo pagué`) e ingresos **marcados como
  recibidos** en esa cuenta desde el último saldo ("¿De verdad llegó?" →
  `Aún no llega`, lo vuelve pendiente).
- Diferencia **positiva**: ingresos pendientes de esa cuenta (como hoy).
- Filtrar por `paymentMethodId` del método que se está cuadrando; hoy la
  lista es global y no dice de qué cuenta habla.
- Cada toque recalcula la vista previa; el usuario ve bajar la diferencia.

Nota: marcar pagado/recibido **no cambia** "Te queda" (cuenta pendientes y
pagados), solo "Ya pagaste/Falta pagar" y el cuadre. El toast lo dice igual
que hoy, con Deshacer.

### 3. Inicio: un aviso, no otro número

Si se eligió `Guardar solo el saldo` con diferencia negativa, Inicio muestra
una línea bajo el hero (no cambia "Te queda"):

> En Bancolombia tienes $1.000.000 menos de lo que dicen tus movimientos.
> **Revisar**

- `Revisar` abre el cuadre de esa cuenta con la diferencia ya cargada.
- Se quita sola al anotar el gasto, al hacer otro cuadre que cuadre, o con
  `Entendido` (una vez).
- Solo para diferencias negativas mayores a un umbral (p. ej. 5 % del saldo
  o $50.000). Las positivas no alarman.
- `role="status"`, texto (no solo color), contraste AA, tamaño de toque 44 px.

La quincena **no se corrige sola**. Se corrige cuando el usuario confirma
el gasto (paso 1.1), porque entonces es un gasto real y cuenta como
cualquier otro: quincena, Análisis ("Sin categoría") y presupuestos.

### 4. Cambios mínimos de código

- `ReconcileMark`: campo opcional `unexplained?: number` (diferencia al
  guardar solo el saldo). Lo lee Inicio para el aviso.
- `ReconcileScreen`: vista previa por signo, tres botones, lista filtrada
  por método y por signo.
- "Fue un gasto": reutilizar la hoja de Nuevo movimiento con valores
  iniciales. **Orden importante:** guardar el movimiento **antes** de
  `writeMark` (o escribir la marca con `at` posterior al `createdAt` del
  gasto). Si la marca va primero, `movedSince` cuenta el gasto en el
  siguiente cuadre y la app esperaría $0 en vez de $1M.
- El gasto **no** usa el concepto `reconcile.concept` ("Ajuste de cuadre"):
  si lo usara, `isReconcileAdjust` lo sacaría de la quincena y no serviría.
  Es un movimiento normal, editable, con concepto "Gasto sin anotar".
- Aviso en Inicio: leer `readMarks()` en `DashboardScreen`.
- Esperado negativo en cuenta o efectivo (CB-1, sigue abierto en 1.24.0):
  aviso "Con lo marcado tu saldo daría negativo…" y **no** ofrecer
  "Fue un gasto". Saldo real negativo en ahorros/efectivo: no aceptar
  (`parseMoney` acepta "-").
- Textos nuevos en `texts.es.ts` y `texts.en.ts`; e2e 75 con dos casos
  nuevos (diferencia negativa → gasto confirmado baja "Te queda"; solo
  saldo → aviso en Inicio). Versión MINOR.

## Textos (es)

| Clave sugerida | Texto |
|---|---|
| `reconcile.short` | Te faltan {diff} |
| `reconcile.extra` | Tienes {diff} más de lo que calcula la app |
| `reconcile.shortWhy` | Según lo que marcaste desde el {date}, tendrías {expected}. Tienes {real}. |
| `reconcile.asExpense` | Fue un gasto que no anoté |
| `reconcile.review` | Revisar lo marcado |
| `reconcile.onlySave` | Guardar solo el saldo |
| `reconcile.expenseConcept` | Gasto sin anotar |
| `reconcile.notArrived` | Aún no llega |
| `reconcile.paidIt` | Ya lo pagué |
| `reconcile.negative` | Con lo marcado, tu saldo daría negativo, y eso no puede pasar. Seguramente falta marcar un ingreso que ya llegó o hay un gasto en la cuenta equivocada. |
| `home.reconcileShort` | En {name} tienes {diff} menos de lo que dicen tus movimientos. |
| `home.reconcileReview` | Revisar |
| `home.reconcileOk` | Entendido |

## Riesgos

| # | Riesgo | Mitigación |
|---|---|---|
| 1 | Marcas en `localStorage`: el aviso de Inicio solo sale en el dispositivo donde se cuadró | Aceptable en esta entrega: el gasto confirmado sí se sincroniza (es un movimiento normal), así que lo importante (la quincena) queda igual en iPhone y web. Sincronizar las marcas (en ajustes del usuario en Supabase) es un lote aparte, aditivo |
| 2 | Otro dispositivo con marca vieja: su próximo cuadre incluye el gasto en `movedSince` | Correcto: el gasto es real y salió de esa cuenta; ambos dispositivos llegan al mismo esperado |
| 3 | Marca escrita antes del gasto (orden) | Ver paso 4; test unitario del orden |
| 4 | El usuario anota "gasto" lo que era causa b/c/d y "Te queda" baja de más | El botón exige confirmar en la hoja; el gasto es editable y borrable; "Revisar lo marcado" va como segunda opción visible |
| 5 | Esperado negativo / saldo negativo | Paso 4: aviso, sin botón de gasto, sin aceptar saldo negativo en ahorros/efectivo |
| 6 | Aviso de Inicio se vuelve ruido | Umbral, solo negativo, se cierra con `Entendido`, se quita al cuadrar de nuevo |
| 7 | `cashInWallet` y el cuadre de efectivo siguen siendo dos números (CB-6) | Fuera de alcance; con el gasto real, ambos bajan igual |

Pre-mortem: "la app me decía que me quedaban $1,5 M y en el banco tenía
$500.000". Señal: marca con `unexplained` negativo y aviso cerrado sin anotar
nada. Con el aviso, al menos la app no lo esconde.

## Alternativas descartadas

- **"Disponible hoy" con el saldo real en Inicio.** Mezcla plan (mes) con
  efectivo (cuenta), no suma bien con varias cuentas, tarjetas ni bolsillos,
  depende de marcas locales y de que el usuario cuadre a menudo. Root ya
  dijo que Inicio no muestra saldos. Dos números grandes para "lo que tengo"
  confunden más que uno.
- **Restar la diferencia de "Te queda" automáticamente.** Es inventar: si
  la causa es b, c o d, la quincena quedaría mal. Es el mismo error del
  ajuste automático, al revés.
- **Volver al "Ajuste de cuadre" (opción B/C).** No cuenta en nada desde
  1.22.1, así que no resuelve lo que preocupa a Root, y trae CB-4/CB-5.
- **Gasto automático sin confirmar.** Viola "la app no inventa nada".
- **Pedir explicación obligatoria antes de guardar.** Bloquea al usuario
  que no sabe por qué; `Guardar solo el saldo` siempre debe estar.
- **Mostrar "Diferencia sin explicar $1M" sin acciones.** Señala el problema
  pero no deja resolverlo; por eso va con los tres botones.

## Decisiones para Root

1. ¿Aprobar la recomendación (tres botones + aviso en Inicio)?
2. Umbral del aviso: 5 % del saldo, $50.000 o cualquier diferencia negativa.
3. ¿Sincronizar las marcas ahora o en un lote aparte?
