# Step up — Refactor de diseño "Índigo" (móvil)

> **Alcance:** solo diseño y comportamiento de interfaz. **No cambia la lógica de dominio** (`src/domain/**`, cálculos de quincenas, cupos de tarjeta, sync). Si algo del prototipo exige dato o lógica nueva, está marcado como **[DATO NUEVO]** y debe resolverse en su propia rama.
>
> **Prototipo de referencia:** `docs/prototipo/Step Up Indigo.dc.html` → teléfono 1a (primera sección de la página). Es navegable y es la fuente de verdad visual. Logo: `docs/prototipo/Step Up Logos.dc.html` → 10d (SVG exacto en `docs/COMPARTIDAS.md`).
>
> **Documentos relacionados** (ya implementados o en curso, no se repiten aquí): `REDISENO.md`, `PRESUPUESTOS-Y-AHORRO.md`, `AHORRO.md`, `AHORRO-AI.md`, `COMPARTIDAS.md`, `ANALISIS-DESKTOP.md`, `BANDEJA.md`.
>
> **Idiomas:** todo texto nuevo en ES y EN (`src/i18n/texts.ts`).

## 0. Reglas transversales

- **Mayúsculas:** toda frase o palabra que inicia un texto empieza con mayúscula. Los meses siempre con mayúscula (Septiembre, Sep). Los títulos de sección en sentence case.
- **Minimalismo y conservadurismo:** una cifra protagonista por pantalla, tarjetas con borde fino y sin sombra en oscuro, color solo con significado (verde = entra o suma, rojo = sale o falta, ámbar = pendiente o aviso, azul = acción).
- **Una sola línea con scroll para chips** (categorías, monedas, tipos de cuenta): centrados cuando caben, y cuando no caben se mueve el contenido, nunca se envuelve ni cambia de posición. "Ver más" solo desaparece al tocarlo y revela el resto en la misma línea. Se implementa con un contenedor `overflow-x:auto` y dentro `display:flex; width:max-content; margin:0 auto`.
- **Campos numéricos escritos:** donde antes había − y +, ahora se escribe (día del mes 1–31, hora). Los steppers solo quedan para montos de presupuesto y metas.
- **Tokens (oscuro / claro)** en `tokens.css`:

| Token | Oscuro | Claro |
|---|---|---|
| paper | `#0B0D12` | `#F4F5F9` |
| surface | `#151922` | `#FFFFFF` |
| sunken | `#1D222C` | `#ECEEF4` |
| line / lines | `#232936` / `#2B323E` | `#E4E7EF` / `#D8DCE8` |
| text / text2 / muted / faint | `#F4F6FA` / `#E2E6EE` / `#A3ABBA` / `#7C8595` | `#0E1220` / `#232A3D` / `#5B6478` / `#99A0B3` |
| q10 (acción) / q25 (aviso) | `#6B8AFF` / `#FFB340` | `#2F4FE0` / `#D98A00` |
| pos / neg | `#3DD16B` / `#FF7A70` | `#12A150` / `#D9453A` |

  Fuente Instrument Sans. Sin hex sueltos en componentes: todo por variables.
- **Logo 10d "Área de crecimiento"** reemplaza al logo actual en toda la app (header, barras laterales, login, notificación de ejemplo, favicon, manifest, íconos PWA). Variantes `dark | blue | light`, ids de `clipPath` y gradiente únicos por instancia (`useId()`). Regenerar `public/icons/*`.

## 1. Barra inferior y botón +

- Barra flotante (píldora) con 3 pestañas: Inicio, Análisis, Ajustes, y el **+** al lado (círculo 62 px en `q10`).
- **El + abre directo la ventana "Nuevo movimiento"** (§3). Se elimina el menú intermedio (Contarle a la app / Nuevo gasto / Nuevo ingreso / Gasto compartido / Nuevo recurrente): todo eso vive dentro de la ventana.

## 2. Inicio

Orden, de arriba a abajo:
1. **Header**: logo + "Step up" a la izquierda; a la derecha un ícono de **personas (Cuentas compartidas)** con un punto ámbar si debes algo o tienes invitaciones, y el selector de mes. Se elimina la tarjeta "Cuentas compartidas" del final.
2. **Hero**: "Hola, {nombre}. Te queda en {Mes}", cifra a 56 px, y la línea de quincena activa ("Quincena del 10 · quedan $X").
3. **Franja "Por revisar"** (solo si hay pendientes): una línea "N movimientos llegaron solos · Revisar ›" con punto ámbar. Abre la pantalla **Por revisar** (§2.1).
4. **Dos tarjetas** en grid 1fr 1fr:
   - **Mis ahorros**: el ahorro **general** del usuario (no el avance de un presupuesto), con la variación del mes ("+ $175.094 este mes"). Tocarla abre Nuevo movimiento en la pestaña Ahorro. El avance contra metas se sigue viendo en Análisis. **[DATO NUEVO]** `savingsTotal` y su variación mensual: se alimentan de los movimientos de categoría Ahorro (apartar suma, sacar resta).
   - **Saldo a favor**: lo que sobró de la quincena o mes anterior y pasó como ingreso. **Siempre visible, sin botón de quitar.** Si el movimiento se elimina desde Movimientos, la tarjeta pasa a `$ 0` (no desaparece), y "Te queda" se recalcula. **[DATO NUEVO]** al cerrar un periodo se crea un `Transaction` de ingreso "Saldo a favor" con `note: "De la {periodo}"` (editable y eliminable como cualquier ingreso; en Análisis no cuenta como ingreso real, ver §5).
5. **Flujos 2×2**: Ya recibiste, Falta recibir, Ya pagaste, Falta pagar (este último abre el desglose).
6. **Falta este mes** con "Ver todos" y la lista de próximos. Un movimiento de categoría Ahorro dice "Se suma a tu ahorro" y, al marcarlo pagado, sube Mis ahorros.
7. Botón "Ver todos los movimientos".

### 2.1 Por revisar (movimientos de automatizaciones)

Pantalla completa con "‹ Inicio", título, subtítulo "Llegaron solos desde tus automatizaciones." y un segmentado **Pendientes · N | Anotados**.
- Cada pendiente: ícono, comercio, origen y hora ("Bancolombia · hace 4 h"), monto, y debajo tres acciones: **chip de categoría** (al tocarlo se despliega una fila con todas las categorías, una sola línea con scroll), **Descartar** y **Anotar**.
- **Anotar** crea el gasto pagado con la categoría elegida (si es "Sin categoría" queda en Compras), baja "Te queda" y pasa el ítem a Anotados.
- **Descartar** lo quita y la app recuerda el comercio para no volver a preguntar. **[DATO NUEVO]** lista de comercios descartados.
- Nota al pie explicando eso. Estado vacío "Todo al día".
- La franja del Inicio desaparece cuando no quedan pendientes.

## 3. Nuevo movimiento (una sola ventana)

Hoja inferior alta con: encabezado (Cancelar, título "Nuevo gasto / ingreso / ahorro" + "recurrente" si aplica, y a la derecha **campana** (recordatorio) y **micrófono** (Contarle a la app)), luego, de arriba a abajo:
1. **Monto** a 54 px (símbolo de la moneda a la izquierda) y **concepto** centrado.
2. **Tipo**: segmentado Gasto | Ingreso | Ahorro.
3. Si es **Ahorro**: toggle **Apartar | Sacar** y una tarjeta "Tu ahorro $actual → $nuevo". El nuevo valor va **en verde al apartar y en rojo al sacar**. En Ahorro **no** hay moneda ni método de pago.
4. **Categorías** en una línea con scroll: 3 visibles + "Ver más" en gastos, **2 + "Ver más" en ingresos** (Salario, Freelance, Reembolso, Otro ingreso). La categoría elegida siempre queda visible. En Ahorro no hay categorías.
5. **Línea discreta** "COP · Hoy · Débito ▾" que despliega: **Dividir con amigos** (abre Cuentas compartidas para elegir cuenta, solo en gastos), **moneda** (chips en una línea con scroll, 3 por defecto + "Ver más"), **método** (Débito / Tarjeta / Efectivo; en ingresos y ahorro no aplica "se paga el…"), **fecha** (botón con mini calendario + Ayer/Hoy/Mañana; una fecha futura deja el movimiento pendiente) y **"Se repite cada mes"**.
6. **Se repite cada mes**: interruptor. Al activarlo se oculta la fecha y aparece "Cada mes, el día [campo escrito 1–31]". Sirve para gasto, ingreso y ahorro.
7. **Teclado numérico** (se oculta mientras el calendario está abierto) y botón de ancho completo: "Guardar gasto", "Guardar ingreso", "Apartar $X" / "Sacar $X" o "Guardar recurrente".
- **Campana (recordatorio por movimiento):** abre un panel pequeño con "Avisarme" y las opciones (General, el mismo día, X días antes, etc.). Resaltada en ámbar si es distinto al general. Reemplaza a la fila de recordatorio que estaba abajo.
- **Micrófono:** simula "Contarle a la app" (en el prototipo llena un gasto de ejemplo). **[DATO NUEVO]** el flujo real de dictado ya existe en `QuickEntrySheet`; solo se re-ubica.
- **Efecto en finanzas:** gasto resta de "Te queda"; ingreso suma (si es futuro, no suma aún); apartar resta de "Te queda" y suma a Mis ahorros; sacar al revés. Fecha futura nunca toca Mis ahorros hasta que se cumple.

## 4. Cuentas compartidas

Entrada por el ícono del header de Inicio (lista), por "Dividir con amigos" dentro de Nuevo movimiento (lista en modo "elige la cuenta"), y por el atajo de navegación. Estructura y reglas de saldo en `COMPARTIDAS.md`. Cambios de este refactor:
- **"Agregar movimiento"** (no "Agregar gasto") con el **mismo formulario** que el movimiento normal: monto con símbolo de moneda, concepto, **"COP ▾"** discreto con monedas en una línea, **fecha** con mini calendario, **"Se repite cada mes"** con día escrito, **Tipo** (Gasto | Ingreso | Ahorro) y **categorías** en una línea con "Ver más". Se agregan solo **¿Quién pagó?** y **¿Cómo se divide?** (Iguales | Porcentaje | Exacto) con la validación en vivo.
- **Efecto por tipo en cada miembro:** gasto → su parte baja "Te queda" (pendiente si pagó otro); ingreso (reembolso recibido por el pagador) → invierte el saldo entre miembros y suma a "Te queda" de cada uno; ahorro → su parte sube Mis ahorros.
- Fecha futura deja el movimiento pendiente. Si es recurrente la nota lo indica.
- Los chips de tipo de cuenta y de categoría usan la misma línea con scroll y "Ver más".

## 5. Análisis

Orden por defecto: **1) Presupuestos, 2) Gastos por categoría, 3) Ingresos vs. gastos (línea), 4) Fijos vs. variables, 5) Por método de pago.** Tendencia del gasto, Gasto por día y Ahorro acumulado existen pero **ocultos por defecto** (se agregan desde la Galería).
- **Encabezado:** título "Análisis" + selector de mes; debajo el segmentado Quincena | Mes | Trimestre | Año; **debajo de ese segmentado, a la derecha, el botón "Organizar gráficos"** (separado, no en el título).
- **Tarjeta de balance** (no igual a Inicio): alineada a la izquierda, "Balance de {Mes}" con **el rango según cuándo te pagan** (por ejemplo "10 Sep – 9 Oct"; en Quincena el rango de esa quincena; Trimestre y Año por los meses completos desde el día de pago), balance a 26 px en verde, y dos barras Ingresos y Gastos con su monto. **Nota:** el saldo a favor no cuenta como ingreso real en estas cifras.
- **Presupuestos y Gastos por categoría:** formato fijo, **sin lápiz** (no editables). Fijos vs. variables y Por método de pago: también fijos, **sin lápiz** (para no tapar su información).
- **Gráficos nuevos** (Ingresos vs. gastos, Tendencia, Gasto por día, Ahorro acumulado y los propios): cada tarjeta lleva un **lápiz** en la esquina y muestra: el dibujo con el valor sobre cada barra o punto final, una fila de resumen (promedio por serie y máximo) y una línea de lectura ("Gastos en Sep: 7,5 M, 3 % más que en Ago.").
- **Al tocar o pasar el mouse** por una columna o un punto: se resalta y abajo sale el detalle en pesos según la configuración (por ejemplo "Mar: Ingresos $ 8.200.000 · Gastos $ 7.100.000 · Sobra $ 1.100.000"; en agrupación diaria "Día 8: Gastos $ 900.000"). **[DATO NUEVO]** series agregadas por día, semana y mes (ingresos, gastos, ahorro acumulado, balance) calculadas con `periodKey`/`periodTotals`; el saldo a favor se excluye.

### 5.1 Editar un gráfico (E1)
El lápiz abre una hoja con **vista previa en vivo** y: **Tipo** (Barras | Línea | Combinado; en Combinado la primera serie es barra y las demás línea), **Qué mostrar** (Ingresos, Gastos, Ahorro, Balance; al menos una), **Agrupar por** (Día | Semana | Mes) y **Periodo** (6 meses, 12 meses, 8 semanas, 14 días según agrupación). "Restablecer el original" en los que vienen por defecto; "Eliminar gráfico" en los propios. Los cambios se guardan por usuario.

### 5.2 Crear desde cero (E3)
"+ Crear gráfico propio" (en Organizar): 3 pasos con vista previa fija. **1 Datos** (Ingresos y gastos, Ahorro acumulado, Solo mis gastos, Lo que yo elija) → **2 Cómo** (tipo, agrupación y, si eligió "Lo que yo elija", las series) → **3 Nombre**. Se agrega en el segundo lugar de la lista.

### 5.3 Organizar (el usuario elige cómo verlo)
Hoja con selector **Lista | Compacta | Galería**:
- **Lista:** filas con ↑ ↓ y ojo (mostrar u ocultar).
- **Compacta:** tarjetas con nombre y tipo y los mismos controles.
- **Galería:** miniaturas de todos los gráficos; tocar agrega o quita (✓ o +).
- Siempre disponibles: "+ Crear gráfico propio" y "Orden original" (restablece el orden y oculta los tres opcionales).
- Reordenar usa flechas. **Pendiente de decidir:** arrastre real (ver preguntas).

## 6. Step up AI

- **Burbuja ✦ flotante**, semitransparente (fondo 55 % `surface`, blur, 85 % de opacidad), **solo en Análisis**, **movible**: se arrastra a cualquier parte de la pantalla (mouse o dedo); un toque corto abre el chat. Inicialmente sobre el + (con separación). Se oculta cuando hay una hoja o pantalla abierta.
- **Todo vive dentro del chat** (ya no existe la pantalla "Ayúdame a ahorrar"): saluda sin volcar datos, responde con los datos del usuario, y ante metas muestra 3 tarjetas (Suave, Equilibrado, Intenso) con veredicto realista. **"Crear este plan" crea el presupuesto ahí mismo** y el chat responde con una tarjeta "Plan creado" y un botón "Ver presupuestos". "‹" cierra el chat y vuelve a Análisis. Reglas del motor y de la IA en `AHORRO.md` y `AHORRO-AI.md`.

## 7. Ajustes

- **Preferencias:** Idioma, Tema y barra, Moneda y **Notificaciones** (nueva, valor "Activadas").
- **Notificaciones:** interruptor general y qué avisar (Pagos próximos, Cuentas compartidas, Saldo a favor, Resumen semanal) y "Enviar notificación de prueba".
- **Recordatorios:** el valor de la fila refleja la configuración ("El mismo día" o "N días antes"). La pantalla empieza en "Cuándo" (se quitó el interruptor "Avisarme en este dispositivo": con las notificaciones activadas basta con la campana por movimiento). La **hora** (en "A las" y en "A una hora exacta") se edita tocándola: abre un **panel pequeño bajo la fila** con un campo para escribir la hora y el selector a. m. | p. m. Sin horas sugeridas.
- **Cómo te pagan:** los **días de pago se escriben** (campo 1–31) en "Dos veces al mes" y en "Una vez al mes"; si el día choca con el otro se ajusta a un valor válido.

## 8. Orden de trabajo sugerido

1. Tokens, mayúsculas, logo 10d y componente de "línea de chips con scroll".
2. Barra + botón + Nuevo movimiento (incluye ahorro, recurrente, campana, hora).
3. Inicio: Mis ahorros, Saldo a favor, Por revisar y el ícono de Cuentas compartidas.
4. Movimiento compartido unificado con el formulario normal.
5. Análisis: tarjeta de balance con rango, orden por defecto, gráficos nuevos, detalle al tocar, E1, E3 y Organizar.
6. Step up AI (burbuja y crear plan dentro del chat).
7. Ajustes: Notificaciones, Recordatorios, Cómo te pagan.
8. ES/EN, pruebas y actualizar los e2e afectados (la barra, el menú del +, Análisis).

## 9. Checklist

Hecho en 1.0.0 (fases 1 a 8, PRs #90 a #98; la numeración vuelve a empezar aquí). Diferencias con lo de arriba,
decididas con Root el 2026-10-15 o por límites técnicos:

- Saldo a favor aparece solo cuando sobra dinero en el periodo (quincena o mes), no siempre.
- En Notificaciones no hay interruptores por tipo de aviso: necesitan cambios en el servidor, y los avisos de Saldo a favor y del resumen semanal todavía no existen. Sí hay un botón de notificación de prueba.
- En el escritorio, Análisis conserva sus cuatro tarjetas; los gráficos nuevos y Organizar son del teléfono.
- "Ayúdame a ahorrar" sigue abriéndose desde un plan activo y desde Presupuestos, para ajustar un plan a mano.
- Ingreso y Ahorro en cuentas compartidas quedan para una rama aparte.

- [x] Tokens claro y oscuro, mayúsculas, logo 10d e íconos PWA
- [x] Chips en una línea con scroll y "Ver más" (categorías, monedas, tipos de cuenta, categorías de Por revisar)
- [x] + abre Nuevo movimiento; ahorro con Apartar/Sacar (verde/rojo), sin moneda ni método
- [x] Recurrente con día escrito; campana de recordatorio; micrófono
- [x] Inicio: Mis ahorros, Saldo a favor (siempre visible), Por revisar, ícono de compartidas
- [x] Movimiento compartido con el formulario normal + quién pagó y cómo se divide
- [x] Análisis: balance con rango, orden por defecto, lápiz solo en gráficos nuevos, detalle al tocar
- [x] E1, E3 y Organizar (Lista, Compacta, Galería)
- [x] Burbuja de Step up AI movible, solo en Análisis; plan creado dentro del chat
- [x] Notificaciones, Recordatorios y días de pago escritos
- [x] `npm run typecheck && npm run lint && npm test && npm run test:e2e` en verde
