# Step up — Análisis en escritorio (reorganización)

> **Solo para la versión web de escritorio** (desde 1100 px de ancho útil). **No cambies nada de la versión móvil ni de tablet**: por debajo de 1100 px, Análisis se queda exactamente como está hoy.
>
> No cambia ninguna lógica ni cálculo. Solo cambia la distribución de las tarjetas que ya existen en `AnalyticsScreen`.
>
> Prototipo de referencia: `docs/prototipo/Step Up Rediseno.dc.html` → sección **4**, opción **4a**.
>
> Todo texto nuevo ("Te sobra", "N excedido", el tooltip de "Organizar gráficos") va en `src/i18n/texts.ts` en ES y EN.

## Cambios

Referencia: prototipo **4a**. Aplica desde 1100 px de ancho útil. Por debajo, todo se apila en una columna.

1. **Encabezado en una fila**: "Análisis" a la izquierda; a la derecha, el segmentado Quincena/Mes/Trimestre/Año (96 px por opción), `MonthNav` y un botón-ícono de 38 px "Organizar gráficos" que abre `ChartManager`. Se elimina el botón ancho del final.
2. **Fila 1**, `grid 1.6fr 1fr`, ambas tarjetas con la misma altura:
   - **Balance**: "Balance de {mes}" + rango, balance a 52 px y una barra de 10 px con gastos (`--danger`) y sobrante (`--positive`).
   - Debajo, 3 datos: Ingresos, Gastos y "Te sobra %".
   - **Ayúdame a ahorrar**: ícono, título, texto con el ahorro estimado del motor y el botón "Ver mi plan". Lleva un degradado verde muy tenue arriba a la izquierda.
3. **Fila 2: Presupuestos a todo el ancho.**
   - Header en una línea: título, "Gastos X de Y" con barra de 90 px y %, "Ahorro X de Y" en verde, "N excedido" en `--danger` (solo si hay) y "Editar".
   - Columnas en `grid repeat(n, minmax(0,1fr))` con gap de 16, de 150 px de alto. El tope va con borde punteado y el relleno, con degradado, sube desde abajo. Excedido: borde y relleno en `--danger`. Meta: relleno en `--positive` y la etiqueta "Meta" sobre el borde.
   - Debajo de cada columna: ícono + nombre (truncado) y "X de Y" + %. Con más de 8 columnas, scroll horizontal.
4. **Fila 3**, `grid 2fr 1fr`, `align-items: start`:
   - **Gastos por categoría**: total + plegar en el header, la barra apilada y la lista en **2 columnas** (primera mitad y segunda mitad, ordenadas por monto).
   - A la derecha, apiladas: **Fijos vs. variables** (barra + 2 datos grandes con su punto de color) y **Por método de pago** (barra + una fila por método con monto y %). Los métodos en $ 0 van al 55 % de opacidad.
5. El plegado de cada tarjeta y el orden de `ChartManager` se mantienen. Las tarjetas ocultas desaparecen de la grilla sin dejar huecos (la fila 3 pasa a 1 columna si solo queda Categorías).

## Implementación

- Usa el `useBreakpoint()` existente (o `matchMedia('(min-width: 1100px)')`). Debajo de 1100 px se renderiza el layout actual sin cambios.
- Crea `AnalyticsDesktopLayout.tsx`, que recibe las mismas tarjetas o datos que ya calcula `AnalyticsScreen` y solo las acomoda en la grilla. No dupliques cálculos.
- Columnas de Presupuestos: reutiliza el componente de columna Tope/Meta y ajusta solo el contenedor (grid a todo el ancho, 150 px de alto).
- Categorías en 2 columnas: divide la lista ya ordenada por monto en `Math.ceil(n/2)` + el resto.

## Checklist

- [ ] Encabezado en una fila con el botón-ícono "Organizar gráficos" (sin botón ancho al final)
- [ ] Fila 1: Balance + Ayúdame a ahorrar, misma altura
- [ ] Fila 2: Presupuestos a todo el ancho, columnas sin cortarse
- [ ] Fila 3: Categorías en 2 columnas + Fijos/variables y Métodos apilados
- [ ] Plegado, orden y ocultar de `ChartManager` siguen funcionando sin huecos
- [ ] Móvil y tablet sin cambios (comparar con capturas antes y después)
- [ ] ES/EN; `npm run typecheck && npm run lint && npm test && npm run test:e2e` en verde
