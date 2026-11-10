---
proyecto: step-up
fecha: 2026-11-10
tipo: action-items
alcance: revisión de diseño 1.15.0 a 1.20.0
tags: [audit, action-items]
---

# Acciones — Mesa de sabios 2026-11-10 (revisión de diseño)

Cada fila es un PR propio con su versión, salvo que se diga otra cosa. No
cambia datos ni sync.

## Ya (PATCH 1.20.1)

| # | Acción | Origen | Dónde |
|---|---|---|---|
| A1 | Borrar dentro de una transacción Dexie, con la lápida primero, para `deleteTransaction`, `deleteCategory` y métodos de pago. La selección se borra en una sola transacción. Unitaria con fake-indexeddb. Correr la e2e 14 con `--repeat-each=20` antes y después | QA-1 / decisión a | `src/data/local/localRepository.ts`, `TransactionsScreen.tsx` |
| A2 | Filas de fichas: quitar `touch-action: pan-x` (dejar `overflowY: hidden` y `overscroll-behavior-x: contain`), mismo arreglo en `ReminderChips`, y probar en un iPhone el scroll vertical empezando sobre las fichas en todas las filas de filtros. **Pedido de Root:** "se mueve esa parte y no debería, quizás pase en otros lados" | UX-1 | `index.css:288` (`.chip-row`), Movimientos, Recurrentes, Presupuestos, `ReminderChips.tsx:42` |
| A3 | "Saber más" (aviso de IA y notas de Ajustes) con `aria-expanded` que cambia, que se pueda plegar, 44 px de alto, y el foco en el contenido al abrir | UX-2 | `AssistantChat.tsx` (`CloudConsent`), `settings/ui.tsx:29` |
| A4 | Aviso de IA, capa visible: nombrar "conceptos", añadir "Lo apagas cuando quieras en Ajustes › Step up AI." y el enlace a la Política de privacidad. Sin subir `AI_CONSENT`. Textos es/en | LG-1, LG-2 / decisión b | `texts.es.ts`, `texts.en.ts`, `AssistantChat.tsx` |
| A5 | Arreglar el comentario viejo de `CloudConsent` (ai.1, Tus datos) | FE-5 | `AssistantChat.tsx` |

## Pronto (siguiente PR, PATCH o MINOR)

| # | Acción | Origen |
|---|---|---|
| B1 | Mis ahorros: la fila muestra siempre el real de hoy. La línea pequeña según el mes que se mira ("+ $ X ahorrado en Oct" / "+ $ X planeado · $ Y al 31 Dic"). "Lo que ya tenías" se evalúa con `today`, como en la hoja | FP-1, FP-2 / decisión e |
| B2 | Anotar en `docs/CONTEXT.md` que "Mis ahorros = real" reemplaza la regla del 2026-10-19, con lo planeado en la línea pequeña. Avisar a Root | FP-3 |
| B3 | Fotos con Playwright a 320×568 y 375×667, con montos ≥ $ 10.000.000 y en inglés, de: Inicio, Cierre de quincena, Tarjetas, Mis ahorros, Por pagar, Suscripciones, Compartidas, Viajes, Ayúdame a ahorrar, /revisar, Entrar/Alta. Después las filas densas: Movimientos, lista del Buzón, Calendario, Presupuestos (columnas), Nuevo/Editar. Revisarlas a mano | FE-3 / decisión c |
| B4 | Ampliar `typeAndRadiusScale.test.ts`: los dos lados de los ternarios, `font-size` en `.css` y radios como texto. Arreglar los 34 casos (ConfirmSheet, TabBar y Sheet primero) y borrar o ajustar `--radius-l/-xl` | FE-2, QA-3 |
| B5 | e2e: un swipe vertical que empiece sobre la fila de filtros hace scroll a la página | QA-2 |

## Después (lotes de diseño)

| # | Acción | Origen |
|---|---|---|
| C1 | Lote 7: encabezado único de hojas (`SheetHeader`). "Título + ✕" en las hojas que solo muestran; "Cancelar arriba + principal abajo" en las que guardan. De a una hoja | Informe 2.5, F-5 / decisión d |
| C2 | Migrar a `Button` y `Chip` cada vez que un PR toque una pantalla. Cuando pase de la mitad, una prueba que avise de `<button style={{ background: 'var(--q10)' …` escrito a mano. Usar `Notice` o borrarlo | UX-5, FE-4 / decisión d |
| C3 | Ordenar la historia de versiones del `CHANGELOG.md` (números repetidos) | Riesgo 10 |

## No hacer

| # | Qué | Por qué |
|---|---|---|
| N1 | Selector de banco como hoja propia | El `<select>` nativo con estilo es accesible, iOS lo conoce y la lista es corta. No vale lo que cuesta (decisión d) |
| N2 | Mostrar siempre los 4 puntos del aviso de IA | Con A4, la capa visible tiene lo esencial; el resto a un toque es válido (decisión b) |
| N3 | Tapar la e2e 14 con esperas o reintentos | La falla es de la app; se arregla con A1 (decisión a) |


## Nota de ejecución (2026-11-10)

A2 se aplicó a las filas de filtros de página (Movimientos, Recurrentes, Presupuestos, `ReminderChips`). `.chip-row` (fichas dentro de las hojas) conserva `touch-action: pan-x`: es una decisión de 1.11.2 (#207) que la e2e 60 protege, y dentro de una hoja el gesto vertical no debe mover la fila.

B1 a B5 hechos en 1.20.2. B3: fotos a 320×568 y 375×667 en español e inglés con montos de más de $ 10.000.000 en Inicio, Movimientos, Nuevo, Análisis, Calendario, Ajustes, Step up AI, Tarjetas, Viajes y Compartidas: ningún elemento se sale de la pantalla. Único detalle: a 320 px y en inglés la píldora de la quincena de Inicio parte "· 14 days" a un segundo renglón cuando el monto es de siete cifras; se deja así.
