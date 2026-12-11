# Step up — Cuentas compartidas

> **Para la sesión que implementa esto:** es un módulo nuevo y aparte, pero se conecta con las finanzas de cada miembro. **A cada persona solo le entra su parte.** Va en móvil y escritorio, en ES y EN.
>
> Prototipo: `docs/prototipo/Step Up Rediseno.dc.html` → 1a. Se entra desde Inicio (tarjeta "Cuentas compartidas"), desde el + ("Gasto compartido") o desde "Ir a".

## Entradas

- **Inicio**: una tarjeta debajo de "Ver todos los movimientos", con el texto "Debes $X · Te deben $Y" y un `›`.
- **Menú +**: "Gasto compartido" abre la lista con el aviso "Elige en qué cuenta va el gasto". Al tocar una cuenta, se abre directamente el formulario del gasto.
- La pantalla completa entra desde la derecha y tapa la barra. Al cambiar de pestaña, se cierra.

## Pantallas

1. **Lista**:
   - Totales "Te deben" (`--positive`) y "Debes" (`--danger`).
   - **Invitaciones recibidas**, con Rechazar o Unirme. Al unirte, la cuenta aparece con sus gastos y tu parte entra a tus movimientos.
   - **Tus cuentas**: ícono del tipo, nombre, avatares que se superponen, "N personas · N pendiente" y tu saldo neto en esa cuenta.
   - CTA "Nueva cuenta compartida".
2. **Cuenta**:
   - Encabezado con ícono, nombre y miembros. Hero con "Debes $X" o "Te deben $X" ("✓ Están a paz y salvo" si no hay saldo). "Invitar" arriba a la derecha.
   - Segmentado **Gastos | Saldos | Miembros**.
   - **Gastos**:
     - Gastos y pagos ordenados por fecha. Cada gasto muestra quién pagó y tu efecto: "tu parte $X" (rojo), "prestaste $X" (verde) o "no participas".
     - Al tocar un gasto se ve el reparto por persona (con % si aplica) y "Eliminar gasto", que también borra tu movimiento.
   - **Saldos**: por persona, "Te debe $X", "Le debes $X" o "A paz y salvo", con el botón "Saldar".
   - **Miembros**: administra / miembro / invitación pendiente (con "Reenviar"), "Invitar amigos" y "Salir de la cuenta". No deja salir si hay saldos pendientes.
   - CTA "Agregar gasto".
3. **Nueva cuenta**:
   - Nombre.
   - Tipo: Hogar, Viaje, Comida, Salidas u Otro (define el ícono).
   - Contactos que usan Step up, con check.
   - Invitar por correo, en chips que se pueden quitar.
   - Nota de privacidad.
   - "Crear cuenta" lleva a Invitar.
4. **Invitar**:
   - Enlace `stepup.app/u/<código>` con Copiar y "Compartir por WhatsApp".
   - Invitar por correo.
   - Lista de pendientes con "Reenviar".
   - "Lo que verán: los gastos de esta cuenta y su parte. Nada de tus otros movimientos."
5. **Nuevo gasto compartido**:
   - Monto grande y concepto.
   - **Fecha** (1.21.0): un chip "Hoy" que abre el calendario; se puede elegir otro día. El movimiento de cada miembro lleva esa fecha, así que cae en el periodo de pago, el mes de Análisis y el presupuesto de ese día. Si se repite, la regla arranca en esa fecha (y anota las repeticiones que ya pasaron).
   - Categoría: la del gasto en las finanzas de cada miembro.
   - **¿Quién pagó?**: chips de miembros.
   - **¿Cómo se divide?**: Iguales | Porcentaje | Exacto, y una fila por miembro con check para incluirlo.
     - Iguales: muestra el monto por persona.
     - Porcentaje: stepper de ±5 % y el valor en $ debajo.
     - Exacto: stepper de ±10.000.
   - Estado de validación en vivo: "Falta 10 % por asignar", "Te pasas por $X", "Suma 100 %" o "Cuadra con el total". Guardar se desactiva hasta que sea válido.
   - Explicación del efecto: "Tu parte ($X) entra a tus movimientos como gasto de <categoría>. Los otros $Y quedan como 'Te deben'."
6. **Saldar**:
   - Avatares "de → para" y el monto con stepper (con tope en el saldo), chip "Todo · $X" y el aviso "Queda pendiente $X" si es parcial.
   - **Datos de pago** de quien recibe (1.21.0): "Transfiérele a X" con banco, tipo y número o llave, y Copiar; si X no los ha puesto, lo dice. Si te pagan a ti, ves y editas los tuyos.
   - Método: Transferencia, Efectivo o Nequi.
   - Nota contable según la dirección (ver abajo).

## Cómo afecta las finanzas de cada miembro (lo más importante, desde 1.5.0)

`drafts` en `src/domain/shared/effect.ts`. Pedido de Root: en Movimientos solo
lo que tú pagas, completo, y una fila por cuenta y mes con lo que queda por
saldar; tocarla abre la cuenta. Plan: `/mnt/project-files/compartidas-mes/plan.md`.

- **Lo que pagaste tú** (gasto, ingreso que recibiste, ahorro, retiro): una fila
  por el **monto completo**, en su categoría, pagada (o pendiente si es de otro
  día). Es la plata que salió o entró de tu bolsillo, y Análisis la cuenta entera.
- **Lo que pagó otro**: no crea fila. Solo suma a lo que le debes a la cuenta.
- **Fila del mes** (`monthTxId(cuenta, mes, moneda)`, `isSharedMonth`): por cada
  cuenta, mes (mes de pago, `displayMonthOf`) y moneda, el neto de lo que te deben
  menos lo que debes: "Viaje te debe" (ingreso) o "Le debes a Viaje" (gasto),
  pendiente, `sharedKind: 'reimbursement'` (no cuenta en Análisis). En una misma
  cuenta y mes no puedes deber y que te deban a la vez: se netea.
- **Pagos** (saldar): cada pago tuyo o hacia ti es su propia fila pagada ("Le
  pagaste a X" / "Reembolso · X") y baja la fila del mes. Los pagos saldan los
  meses más viejos primero; meses con signo contrario se compensan entre sí
  (`settle`). Cuando la fila del mes llega a cero, desaparece.
- Con "Todo en una moneda" la fila del mes va en la moneda única. "Simplificar
  deudas" no cambia tus filas: solo cambia a quién le pagas dentro de la cuenta.
- **Editar o eliminar un gasto** recalcula o borra la fila completa y la del mes.
- Las copias que vienen de un movimiento que se repite muestran tu fila completa
  pendiente, pero lo que te deben o debes solo cuenta cuando la cuenta ya lo
  tiene: así las filas del mes suman lo mismo que Saldos.
- **Moneda** (desde 1.27.0, migración 0029): cada fila se convierte a tu moneda
  principal. Hasta su fecha sigue la tasa del día (la tarjeta cobra en dólares
  ese día); desde su fecha queda fija con la tasa de ese día ("equivale a 10 USD").
- "Todo en una moneda" muestra la tasa en el sentido que se lee: "1 USD = 3.183 COP".

## Tipos y el fondo de la cuenta (1.0.0, migración 0035)

Agregar y editar usan la hoja del + (`NewMovementSheet` con `shared`); lo
propio de Compartidas vive en `src/features/shared/SplitSection.tsx`.

- `kind`: `expense` | `income` | `saving` | `withdrawal` (Sacar). Signo
  (`kindSign`, `shared_sign`): +1 gasto/ahorro (salió de quien pagó: los
  demás le deben su parte), −1 ingreso/retiro (le llegó a quien recibió: él
  les debe su parte a los demás).
- `paid_by` null = "La cuenta": el fondo común. Sin reparto, sin deudas, sin
  filas personales. Saldo del fondo (`fundBalances`) = ingresos − gastos −
  ahorros + retiros, por moneda; arriba en la cuenta.
- Finanzas personales: ver arriba (lo que yo pagué o recibí completo; lo
  demás solo en la fila del mes). Ahorro en Mis ahorros (categoría Ahorro),
  retiro igual pero `savingsOut`.
- Repetir: mensual en un día (las reglas semanales viejas siguen).
- Campana: recordatorio solo de mi parte. Método/cuotas no aplican.
- Servidor: `shared_add_movement` y `shared_edit_movement` (las viejas
  `shared_add_expense`/`shared_edit_expense` siguen para la versión en main).

## Saldos

- Saldo entre tú y X = Σ(partes de X en gastos que pagaste tú) − Σ(tu parte en gastos que pagó X) − pagos de X a ti + pagos tuyos a X.
- Positivo: X te debe. Negativo: le debes a X.
- Por moneda: cada moneda es un saldo aparte ("Yair te debe 10 USD y 50.000 COP"), se salda por separado (`shared_settle` con `p_currency`) y para salir de la cuenta todas deben estar en cero. Inicio las suma convertidas a tu moneda principal.
- Neto de la cuenta = Σ saldos. Totales de Inicio = suma de los positivos y suma de los negativos por separado (no se netean entre cuentas).
- Centavos (desde 1.28.0): en monedas con centavos (USD, EUR, MXN…) los montos de la cuenta van en centavos (`src/domain/shared/money.ts`); COP, CLP y ARS en pesos enteros. 20 USD entre 3 = 6,67 / 6,67 / 6,66. El servidor solo suma, no cambia.
- El reparto por porcentaje redondea al peso y pone el residuo en el primero. En partes iguales, el residuo se reparte de a una unidad, empezando por quien pagó (20 USD entre 3 = 7/7/6).

## Simplificar deudas y la lista (1.4.0)

- Lista de Compartidas: totales y saldo de cada cuenta en tu moneda principal, contando solo los pagos simplificados. Dentro de la cuenta, cada monto en su moneda.
- Pestaña Historial: qué deuda se pasó a quién y por qué (`passedDebts`) y cada pago de deuda con su fecha.
- Una fila que la cuenta borró y vuelve regresa con su mismo id (se levanta su lápida local y en la nube, `materializeShared`); un "pagado" que puso la cuenta sigue a la cuenta (`accountStatuses`); uno que el usuario marcó a mano se queda.

## Datos (Supabase + Dexie)

- `shared_groups`: id, name, type, invite_code, created_by.
- `shared_members`: group_id, user_id | email, role (admin | member), status (pending | active | left).
- `shared_expenses`: id, group_id, concept, category_key, amount, currency, paid_by, split_mode (equal | pct | exact), date, created_by.
- `shared_splits`: expense_id, member_id, amount, pct.
- Desde 0024: el gasto guarda también `category_name` (la categoría que eligió quien lo anotó; cada miembro lo lleva a la suya con ese nombre, si no a la de la clave, si no a "Otros"), y si se anotó en otra moneda `original_currency`, `original_amount` y `fx_rate` (el monto sigue en la moneda de la cuenta). `shared_recurring` guarda los gastos que se repiten (semanal, cada 2 semanas, mensual, anual) con su reparto; `shared_materialize`, que la app llama en cada sincronización, anota los que llegaron a su fecha (índice único regla + fecha) y `shared_stop_recurring` los detiene. Desde 1.2.3 cada miembro ve en sus movimientos las próximas veces (al menos ~95 días; desde 1.1.2 hasta el mes más lejano que haya mirado, con tope de 2 años, guardado en el dispositivo y solo creciente: `extendSharedHorizon` en data/sync/shared.ts) como pendientes, copias de la última anotada (`upcoming` en domain/shared/effect.ts); desde 1.1.1 también la fila del mes ("X te debe") de esos meses, con lo que dejarán esas copias (los pagos solo saldan los meses reales); el día que el servidor la anota, la real toma el lugar de la copia. Borrar la única anotada de una regla también la detiene.
- `shared_settlements`: id, group_id, from, to, amount, method, date.
- Desde 0028: **datos de pago** en la fila de `settings` de cada persona (`pay_bank`, `pay_account_type` savings | checking | wallet | key, `pay_account`), guardados una vez y sincronizados como el perfil (Miembros → tu fila → "Agregar tus datos de pago"). La RLS de settings sigue igual (solo la propia fila); `shared_snapshot` añade `pay_info` a cada miembro ACTIVO de las cuentas de quien llama. Invitados pendientes y quienes salieron no los ven ni se muestran.
- Desde 0036 (1.6.0): **varias cuentas** (hasta 5) en `settings.pay_accounts` (jsonb), nacionales (savings | checking | wallet | key) o internacionales (intl con IBAN/número + SWIFT, paypal, wise). Las columnas de 0028 guardan la primera nacional para versiones viejas. La lista llega aparte por `shared_pay_accounts()` (id de miembro → cuentas, solo miembros ACTIVOS de las cuentas de quien llama); sin esa función la app usa el `pay_info` del snapshot.
- RLS: solo miembros `active` leen y escriben su grupo. Los movimientos personales siguen privados. La sincronización crea o actualiza el `Transaction` de cada miembro con un trigger o Edge Function (`on shared_splits change`).
- Invitación por enlace: `/u/<code>` → login o registro → aceptar. Los pendientes pueden incluirse en repartos (el gasto les aparece al aceptar).

## Arreglos de la auditoría 2026-10-26 (migración 0039)

- **Salir**: lo que se repite y pagaba quien sale se detiene; en lo demás sale del reparto (partes iguales: se divide entre los que quedan; porcentaje o exacto: su parte pasa a quien paga). En sus movimientos se borran las copias próximas y las filas del mes de esa cuenta; lo real se queda.
- **Repetidos**: las próximas veces salen de la regla (el snapshot trae su monto y reparto), no de la última anotada. Al editar una copia de un repetido que creaste: "Solo esta" o "Esta y las siguientes" (`shared_edit_recurring`).
- **Eliminar**: solo quien anotó el movimiento (lo de antes sin autor, cualquiera). Los demás ven "Solo X puede eliminarlo".
- **Pagos simplificados** (`shared_settlements.simplified`): con alguno, no se puede apagar "Simplificar deudas" ni cambiar o apagar "Todo en una moneda" con pagos en esa moneda.
- La fila del mes en una moneda convierte el total corrido por moneda: suma lo mismo que Saldos. Un pago cuyo gasto se borró cae en su propio mes (antes rompía la sincronización de todas las cuentas).
- El margen de redondeo de "Todo en una moneda" cuenta solo a quienes no han salido.

## Congelar una cuenta (1.43.0, migración 0069)

Pedido de Root (2026-12-11). Plan y mesa: `/mnt/project-files/compartidas-congelar/`.

- Cualquier miembro activo congela o descongela (Miembros, ConfirmSheet). El día es el del teléfono (`p_today`, con tope ±1 día: el servidor va en UTC). Todos los demás reciben un push (`shared_notices` → `send-reminders`).
- **Días congelados**: estrictamente entre `from_date` y `to_date` (`shared_freezes`; `to_date` null = congelada ahora). El día en que se congela y el día en que se descongela cuentan normal; descongelar el mismo día borra la fila.
- Un movimiento con fecha en un día congelado queda **dormido** (`shared_dormant`): no suma en `shared_pair`/`shared_net` (saldar, salir, sacar) ni en Saldos, y el snapshot lo manda aparte (`dormant`), así que la app nunca lo ve en `expenses` ni crea filas con él. Los pagos nunca quedan dormidos y se puede saldar congelada (lo de antes se debe).
- Repetidos: `shared_materialize` salta para siempre las fechas congeladas. Con la cuenta todavía congelada solo salta las de antes de ayer (servidor) y espera, para no perder el día en que se descongele. El snapshot no manda repetidos mientras esté congelada (no hay copias próximas).
- Congelada, el servidor rechaza agregar, editar, borrar y editar repetidos (`shared:frozen`). Las funciones de siempre quedaron como `*_0035`/`*_0039` detrás de una envoltura con el mismo nombre. Lo dormido lo puede borrar quien lo anotó una vez descongelada.
- Lo que se debía antes de congelar sigue en Movimientos con la nota `shared.tx.frozenNote`.

## i18n (ES / EN)

Cuentas compartidas / Shared accounts · Te deben / You are owed · Debes / You owe · Gastos / Expenses · Saldos / Balances · Miembros / Members · Saldar / Settle · Iguales / Equal · Porcentaje / Percent · Exacto / Exact · ¿Quién pagó? / Who paid? · ¿Cómo se divide? / How is it split? · A paz y salvo / Settled up · Invitar amigos / Invite friends · Gasto compartido / Shared expense · todos los mensajes de validación y las notas contables del prototipo.

## Escritorio (prototipo 6a)

- Sidebar con un ítem nuevo: **Compartidas** (entre Análisis y Ajustes). En móvil no hay pestaña nueva; se entra desde Inicio o desde el +.
- **Columna izquierda de 340 px**: título, botón `+` (nueva cuenta), totales "Te deben" y "Debes", invitaciones recibidas y la lista de cuentas. La cuenta seleccionada lleva borde `--q10` y fondo `--q10s`.
- **Panel derecho**: encabezado con ícono, nombre, miembros y los botones "Invitar" y "+ Agregar gasto". Debajo, apilado:
  - **Tabla de gastos**, con las columnas | Concepto (con "Pagó X · iguales/%/exacto") | Fecha | Total | Tu efecto |. Al hacer clic en una fila se despliega el reparto por persona y "Eliminar gasto".
  - Debajo de la tabla, en `grid 1fr 1fr`: **Saldo** (hero + una fila por persona con "Saldar") y **Miembros** ("Reenviar" en pendientes, "Invitar amigos", "Salir").
  - En escritorio no hay pestañas: gastos, saldos y miembros se ven a la vez.
- **Diálogos centrados** (Esc o clic fuera cierra; Cancelar + CTA abajo a la derecha):
  - Nuevo gasto (820 px): a la izquierda monto, concepto, categoría y quién pagó; a la derecha el reparto con validación y la nota del efecto.
  - Saldar (460 px).
  - Invitar (520 px): enlace con Copiar y WhatsApp, correo y pendientes.
  - Nueva cuenta (560 px): contactos en grid de 2.

## Tests

- Unitarios `domain/shared/`: reparto iguales, % y exacto (residuos), saldo por par y neto, saldar parcial o total, efecto en `Transaction` (pagado / pendiente / sin parte), reembolso que no cuenta como ingreso.
- e2e `44-shared-accounts`: crear cuenta → invitar por correo → agregar gasto 40/30/30 → aparece "tu parte" en Movimientos → saldar → saldo en 0 → salir de la cuenta.

## Checklist

- [ ] Modelo, migración y RLS
- [ ] Dominio de reparto y saldos + tests
- [ ] Lista, cuenta (3 pestañas), nueva cuenta, invitar, nuevo gasto y saldar
- [ ] Movimiento por miembro, pendiente o pagado, y reembolso sin ingreso
- [ ] Entradas en Inicio y en el +
- [ ] Escritorio
- [ ] ES/EN, typecheck, lint, test y e2e en verde


## Logo nuevo: 10d "Área de crecimiento"

> Reemplazado en 1.2.0 por el logo D1 "Guiño que sube" (`src/components/ui/Logo.tsx`, `logoMark.ts`, `scripts/generar-iconos.mjs`). Lo de abajo queda como historia.

Reemplaza al logo 1c (S de bloques) en **toda** la app: `Logo.tsx`, BrandBar/sidebar, login, favicon, manifest e íconos PWA. Referencia: `docs/prototipo/Step Up Logos.dc.html` → 10d.

El ícono entero es un gráfico de área recortado al tile: una curva que sube de esquina a esquina, con degradado y un punto en "hoy".

```svg
<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <clipPath id="su-clip"><rect width="24" height="24" rx="5.5"/></clipPath>
    <linearGradient id="su-fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6B8AFF" stop-opacity=".95"/>
      <stop offset="1" stop-color="#6B8AFF" stop-opacity=".15"/>
    </linearGradient>
  </defs>
  <rect width="24" height="24" rx="5.5" fill="#0B0D12"/>
  <g clip-path="url(#su-clip)">
    <path d="M0 6H24M0 12H24M0 18H24" stroke="#6B8AFF" stroke-width=".4" opacity=".25"/>
    <path d="M0 19.5C4 19 6 15 10 14.5S15 9.5 18.5 8.6S22 5 24 4.2V24H0Z" fill="url(#su-fill)"/>
    <path d="M0 19.5C4 19 6 15 10 14.5S15 9.5 18.5 8.6S22 5 24 4.2" fill="none" stroke="#FFB340" stroke-width="1.7"/>
  </g>
  <circle cx="18.5" cy="8.6" r="2.2" fill="#0B0D12"/>
  <circle cx="18.5" cy="8.6" r="1.4" fill="#FFB340"/>
</svg>
```

Variantes (cambia solo estos colores):
- **Oscuro (default)**: fondo `#0B0D12`, área `#6B8AFF`, línea y punto `#FFB340`, anillo del punto = fondo.
- **Azul**: fondo `#2F4FE0`, área `#FFFFFF`, línea y punto `#FFB340`, anillo `#2F4FE0`.
- **Claro**: fondo `#FFFFFF`, área `#2F4FE0`, línea y punto `#F29A0B`, anillo `#FFFFFF`.
- Junto a "Step up" el ícono va dentro de su propio tile (radio de 7 px a 30 px), nunca suelto: el área necesita el recorte.
- `Logo.tsx`: prop `variant: 'dark' | 'blue' | 'light'`. Los ids `su-clip` y `su-fill` deben ser únicos por instancia (`useId()`).
- Regenerar `public/icons/*` (192, 512, maskable, apple-touch, favicon 32/16) con `node scripts/generar-iconos.mjs` usando este SVG. Para maskable, deja el fondo a sangre sin `rx`.
