# Step up: Tutorial de bienvenida (móvil)

> **Alcance:** solo interfaz. No cambia la lógica de dominio. **Prototipo de referencia:** `docs/prototipo/Step Up Tutorial.dc.html` (1a). Tokens y reglas de `REFACTOR-INDIGO.md` (mayúscula inicial, sin hex sueltos, Instrument Sans).

## 1. Cuándo aparece

- Una sola vez, justo después del setup inicial, sobre **Inicio**. **[DATO NUEVO]** bandera `onboardingTourDone` por usuario.
- Se repite desde Ajustes con "Ver el recorrido otra vez".
- Si Inicio está vacío, el recorrido usa datos de ejemplo marcados "Ejemplo" y los quita al terminar.

## 2. Formato

Recorrido guiado sobre la pantalla real: fondo atenuado `rgba(5,7,11,.78)`, un recuadro de resalte con borde `q10` (2 px) y una tarjeta con la explicación.

- **Tarjeta:** radio 24, `surface` con borde `lines`, a 16 px de los bordes. Contiene contador "N de 4" en `q10`, título 19 px/700, texto 14 px en `muted`, y una fila con **Omitir** (texto), indicador de pasos (el activo de 18 px en `q10`) y **Siguiente** (píldora de 42 px en `q10`).
- **Posición:** debajo del resalte si este está arriba, encima si está abajo. Transición de 350 ms al cambiar de paso.
- **Omitir** siempre visible. No bloquea la navegación fuera del recorrido. Máximo 4 pasos y una pantalla final.

## 3. Pasos

| # | Resalta | Título | Texto |
|---|---|---|---|
| 1 | Cifra principal de Inicio | Tu saldo disponible | Lo que te queda hasta tu próximo pago, según la quincena o el mes activo. |
| 2 | Tarjeta "Puedes gastar hoy" (solo con movimientos) | Puedes gastar hoy | Lo que alcanza por día; las barras por día, hoy resaltado. |
| 3 | Botón + | Anota un movimiento | Gasto, ingreso o ahorro; dictado y recordatorio. |
| 4 | Botón del buzón (sin nube, la franja por confirmar) | Tu buzón | Avisos del banco y atajos; deslizar para anotar, editar o descartar; anotar todos los completos. |
| 5 | Botón de Compartidas (solo con nube) | Cuentas compartidas | Dividir gastos; cada quien ve lo que debe y lo salda. |
| 6 | "Ver todos" | Todos tus movimientos | Buscar, filtrar (categoría, del buzón), seleccionar varios, viajes. |
| 7 | Pestaña Análisis | Análisis y Step up AI | Balance, ingresos vs. gastos, presupuestos, por categoría y comercio, Step up AI. |
| 8 | Pestaña Ajustes | Ajustes | Cómo te pagan, métodos de pago, presupuestos, categorías, recurrentes, recordatorios, avisos del banco, repetir el recorrido. |

- Un paso cuyo elemento no está en pantalla se salta, y el contador ("N de total") cuenta solo los que se muestran. El + sigue visible durante el recorrido (`data-tour-dialog`).

- El paso 1 y la línea bajo la cifra de Inicio se adaptan a "Cómo te pagan" (Dos veces al mes | Una vez al mes). Línea de ejemplo: "Quincena del 10 · quedan $X" o "Mes del 10 Sep al 9 Oct · quedan N días".
- Si no hay movimientos por confirmar, el paso 3 se muestra sobre un ejemplo marcado "Ejemplo".
- Los rectángulos de resalte se calculan con la posición real del elemento (`getBoundingClientRect`) más 6 px de margen, sin salirse del ancho de la pantalla.

## 4. Pantalla final

Hoja inferior: título "Todo listo", texto "Registra tu primer movimiento y verás cómo cambia tu saldo disponible. Puedes repetir este recorrido en Ajustes.", botón principal **"Registrar mi primer movimiento"** (abre Nuevo movimiento) y texto secundario "Ir a Inicio".

## 5. Fuera del recorrido

Cuentas compartidas, recordatorios y personalizar gráficos no entran. Se explican en contexto la primera vez que se abre cada pantalla, con un mensaje pequeño y descartable (una sola vez por pantalla).

## 6. Prompt para Claude Code

```
Lee docs/TUTORIAL.md, docs/REFACTOR-INDIGO.md y el prototipo docs/prototipo/Step Up Tutorial.dc.html (1a).

Implementa el tutorial de bienvenida sobre Inicio: componente GuidedTour con 4 pasos y pantalla final, según las secciones 2, 3 y 4 de TUTORIAL.md. Solo tokens existentes (sin hex sueltos), en ES y EN.

- Se muestra una sola vez tras el setup inicial. Guarda la bandera onboardingTourDone por usuario ([DATO NUEVO], sin tocar src/domain/**).
- El resalte se calcula con la posición real de cada elemento (data-tour="saldo|nuevo|buzon (o por-confirmar)|barra") y se mantiene dentro de la pantalla.
- El paso 1 cambia de texto según "Cómo te pagan" (quincena o mes).
- Usa el término "Movimientos por confirmar" y "saldo disponible", nunca "llegan solos" ni "Te queda".
- "Omitir" siempre visible; "Registrar mi primer movimiento" abre Nuevo movimiento.
- Agrega "Ver el recorrido otra vez" en Ajustes.

Al terminar corre: npm run typecheck && npm run lint && npm test && npm run test:e2e, y agrega un e2e del recorrido (completar, omitir y repetir).
```

## 7. Notas de la implementación (1.7.0)

- Código: `src/features/tour/` (`GuidedTour.tsx`, `tourFlag.ts`). La bandera `onboardingTourDone` vive en `localStorage` por usuario (`stepup.onboardingTourDone:<id>`): `false` la deja pendiente (al terminar el setup o desde Ajustes), `true` al completar u omitir. Quien ya usaba la app no la tiene y no ve el recorrido solo.
- Solo en teléfono y tableta; en escritorio la web muestra la landing.
- Textos ajustados a la app actual: la franja dice "Tienes N movimientos por confirmar · Confirmar ›"; el + abre la hoja "Nuevo gasto" con Gasto/Ingreso/Ahorro, micrófono y campana, así que el paso 2 lo dice así; la cifra de Inicio sigue diciendo "Te queda en…"; no hay etiqueta "Vas bien"; las fechas del paso 1 salen del período real.
- El recorrido no es un `[role=dialog]`: con uno abierto el + se esconde, y el paso 2 lo resalta.
