# Step up: Bolsillos de ahorro (móvil)

> **Alcance:** solo interfaz de Inicio, hoja de Mis ahorros y Nuevo movimiento · Ahorro. **Prototipo:** `docs/prototipo/Step Up Bolsillos Indigo.dc.html`. Tokens y reglas de `REFACTOR-INDIGO.md`.

## 1. Concepto

- **Mis ahorros** sigue siendo el total. Los **bolsillos** son una división de ese total por propósito (viaje, emergencia, estudios…).
- Existe siempre **"Sin asignar"**: el ahorro que no está en un bolsillo. No se edita ni se elimina, y su saldo se calcula solo (`total − suma de bolsillos`). Todo ahorro previo cae aquí, sin migración manual.
- **No hay cambios de pantalla.** Todo se hace en hojas inferiores, igual que "Falta pagar".
- Verbos: **Ingresar**, **Sacar**, **Mover** (antes "Apartar"). Hablar de "saldo disponible", no "Te queda".

## 2. Inicio

La tarjeta **Mis ahorros** conserva su lugar y suma una barra de colores de 5 px, un segmento por bolsillo (más "Sin asignar" en gris), con ancho proporcional al saldo (mínimo 2 %). Tocarla abre la hoja de bolsillos.

## 3. Hoja "Mis ahorros" (inferior)

Alto máximo 88 %, con scroll interno. Tiene tres vistas dentro de la misma hoja:

**Lista**
- Total (36 px/700), variación del mes, acciones **Ingresar** (principal), **Sacar** y **Mover**.
- Barra de colores de 8 px y lista de bolsillos: punto de color, nombre, saldo, barra de avance de 5 px y línea "Meta $X · llevas N %" o "Sin meta".
- Botón punteado "+ Nuevo bolsillo". Tocar un bolsillo lo edita.

**Formulario Ingresar / Sacar / Mover**
- Monto grande como campo de texto, centrado junto al $ y con separador de miles al escribir. **Sin atajos de montos sugeridos.**
- Selector de bolsillo en una línea con scroll lateral ("Bolsillo", o "De" y "A" en Mover).
- Tarjeta de una sola línea "bolsillo · antes → después" del bolsillo elegido (verde al ingresar, rojo al sacar). Nota: ingresar baja el saldo disponible y sube Mis ahorros; sacar al revés; mover no cambia ninguno.
- El botón se desactiva si el monto es 0, supera el saldo del bolsillo al sacar o mover, o origen y destino son iguales.

**Crear / editar bolsillo**
- Nombre, meta opcional (con separador de miles al escribir, ej. 3.000.000) y color (8 de la paleta, en varias filas).
- Eliminar pide tocar dos veces; su saldo pasa a "Sin asignar". El total no cambia.

## 3b. Metas con fecha (1.50.0)

- Con meta, el bolsillo acepta una fecha opcional **"Para cuándo"** (selector de fecha del teléfono; "Quitar fecha" la borra). Sin meta no hay fecha.
- La lista y la vista del bolsillo dicen "Meta $X para el 20 Jun · llevas N %" y debajo **"Guarda $Y en cada pago (N pagos)"**: lo que falta dividido entre los días de pago desde hoy hasta la fecha, redondeado hacia arriba al mil en pesos. Si ya llegó: "Meta lograda"; si la fecha pasó: "La fecha ya pasó: faltan $Z".
- **Llegó tu pago** cuenta también el pago que se está repartiendo y sugiere ese monto en el bolsillo, salvo que haya un reparto anterior guardado (ese gana).
- Dato: `targetDate` va dentro del jsonb `data` de `savings_pockets`, sin columna ni migración. Una app anterior a 1.50 que edite el bolsillo lo borra (gana la última escritura).

## 4. Botón + · Ahorro

**No se rediseña el formulario existente.** Se conserva tal cual (encabezado con recordatorio y micrófono, monto con concepto, pestañas Gasto | Ingreso | Ahorro, Ingresar | Sacar, tarjeta "Tu ahorro", fecha y teclado numérico) y solo se agrega, bajo la tarjeta "Tu ahorro", la fila de bolsillos:
- Etiqueta **"Ingresar en el bolsillo"** / **"Sacar del bolsillo"** (debe quedar claro que es un bolsillo).
- Chips de bolsillos en una sola línea con scroll lateral. Por defecto "Sin asignar".
- La tarjeta **"Tu ahorro"** parte del saldo del bolsillo elegido.
- Al guardar suma o resta en ese bolsillo y en el total. Sacar no puede superar el saldo del bolsillo.

## 5. Datos

`Pocket { id, nombre, saldo, meta?, color }`. Total de ahorros = suma de bolsillos + sin asignar. **[DATO NUEVO]** la tabla de bolsillos y el campo `pocketId` en los movimientos de ahorro (nulo = Sin asignar). Los movimientos de ahorro existentes quedan con `pocketId` nulo.

## 6. Prompt para Claude Code

```
Lee docs/BOLSILLOS.md, docs/REFACTOR-INDIGO.md y el prototipo docs/prototipo/Step Up Bolsillos Indigo.dc.html.

Implementa los bolsillos de ahorro según BOLSILLOS.md, solo con tokens existentes (sin hex sueltos; los 8 colores salen de la paleta actual), en ES y EN:
1. Barra de colores por bolsillo en la tarjeta Mis ahorros de Inicio.
2. Hoja inferior "Mis ahorros" (lista, formulario Ingresar/Sacar/Mover y crear/editar/eliminar) que se abre al tocar esa tarjeta, sin navegar a otra pantalla.
3. Selector de bolsillo en Nuevo movimiento · Ahorro (+), con la tarjeta "Tu ahorro" calculada sobre el bolsillo elegido.

Modelo: Pocket y pocketId nulo = "Sin asignar" ([DATO NUEVO], sin migración manual: el saldo sin asignar es total − suma de bolsillos). Cambia "Apartar" por "Ingresar" en toda la app. No toques src/domain/** más allá de lo necesario para el campo pocketId.

Validaciones: sacar y mover no pueden superar el saldo del bolsillo; mover no cambia el total ni el saldo disponible; eliminar un bolsillo pasa su saldo a Sin asignar tras confirmar.

Al terminar corre: npm run typecheck && npm run lint && npm test && npm run test:e2e y agrega e2e de ingresar, sacar, mover, crear, eliminar y del selector en el +.
```

## 7. Cómo quedó en la app (1.1.0)

- Datos: migración `0037_savings_pockets.sql` (tablas `savings_pockets` y `savings_moves`, columna `pocket_id` en `transactions` y `recurring_rules`). El saldo de cada bolsillo se calcula en `src/features/pockets/balance.ts`; Sin asignar = total − bolsillos.
- Sacar solo baja Mis ahorros y no vuelve al saldo disponible (regla de Índigo), aunque el prototipo diga lo contrario. Desde 1.54.0 Sacar pregunta "¿A dónde va?": "A tu disponible" (por defecto) escribe un ingreso `fromsav:` que sube Te queda sin contar como ingreso; "Solo de mis ahorros" es el Sacar de antes.
- Sin teclado propio: el monto usa el teclado del celular.
- Eliminar un bolsillo usa la hoja de confirmación (ConfirmSheet, docs/DIALOGOS.md) en vez de "tocar dos veces".
- Colores: `--q10`, `--positive`, `--q25`, `--cat-educacion`, `--cat-hogar`, `--cat-salud`, `--cat-alimentacion`, `--cat-entretenimiento`; Sin asignar `--text-faint`.
- En el +, la fila de bolsillos solo aparece si hay bolsillos, no con "¿Ya lo tenías ahorrado?" (eso va a Sin asignar) ni en cuentas compartidas. Un ahorro que se repite guarda su bolsillo y sus copias caen ahí.
- Los respaldos (exportar/importar) aún no incluyen los bolsillos.

## 8. Desde el Buzón (1.13.0)

- Al revisar un gasto (o un retiro) en el Buzón aparece "Sale de un bolsillo" con "No" y los bolsillos con saldo. Elegir uno guarda el movimiento con `pocketId` y `fundedAmount` (lo mismo que usa un viaje): baja el bolsillo y Mis ahorros, no "Te queda", y el gasto cuenta en Análisis.
- Con "Pasar a efectivo" el retiro queda como movimiento a la billetera (`isCashMove`) que además baja el bolsillo. Lo que se gaste luego en efectivo se anota como cualquier gasto del mes.
- Tope: el saldo del bolsillo; lo que pase de ahí es del mes. No aparece en ingresos, en Ahorro ni cuando un viaje ya paga con su bolsillo.
