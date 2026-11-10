---
proyecto: step-up
fecha: 2026-11-10
tipo: resumen
alcance: revisión de diseño 1.15.0 a 1.20.0 (PR #219, #220, #222, #223, #224, #225)
expertos: finanzas-personales, ui-ux-design (+a11y), frontend (+mobile), testing-qa, legal, risk-analyst
tags: [audit, resumen]
---

# RESUMEN — Mesa de sabios, revisión de diseño (2026-11-10)

## Veredicto general
**Aprobada, con un PATCH 1.20.1 antes del próximo lote de diseño.**

Los seis lotes hacen lo que pedían las prioridades 1 y 2 del informe, más
buena parte de la 3:
- Buzón sin recuadro verde y con "⋯".
- Movimientos llega antes a la lista y tiene la barra de selección abajo.
- Editar es igual a Nuevo.
- Inicio con dos pastillas y Mis ahorros con un solo número.
- Un solo azul para la acción principal.
- Estados vacíos iguales.
- Step up AI con fila propia en Ajustes.
- Escala de 6 tamaños y 4 radios, con su prueba.

No tocan esquema, sync ni textos push, así que no hay que redesplegar
`ingest`.

El único problema serio **no es de hoy**: borrar un movimiento no es atómico,
y por eso un recurrente borrado puede reaparecer (la e2e 14 lo destapó). Lo
demás es pulido que conviene cerrar pronto: filas de fichas en iPhone,
huecos de la prueba de escala, textos a 34 px en pantallas estrechas, el
aviso de IA y Mis ahorros en meses pasados.

## Hallazgos

| ID | Severidad | Hallazgo | Acción |
|---|---|---|---|
| QA-1 / FE-1 | **P1** | `deleteTransaction` borra la fila, luego los recordatorios y al final la lápida, en pasos separados y sin transacción. Una recarga o un cierre justo después, o una generación de recurrentes que se cruza, hace que `materializeRecurringRules` lo vuelva a crear (y lo suba a la nube). Mismo patrón en `deleteCategory` y métodos de pago. Viene de antes de hoy | A1, ya |
| UX-1 | P2 | El arreglo de las fichas puso `touch-action: pan-x`: un gesto vertical que empieza sobre los filtros no hace scroll a la pantalla ni recarga. `ReminderChips` sigue sin `overflowY: hidden` (ahí todavía se mueve). Es lo que Root vio: "se mueve y quizás pase en otros lados" | A2, ya |
| UX-2 | P2 | "Saber más" (aviso de IA y notas de Ajustes): `aria-expanded={false}` fijo, el botón desaparece y el foco se pierde, no se puede plegar, y mide 36 px de alto | A3, ya |
| LG-1 | P2 | La capa visible del aviso de IA no dice que se puede apagar ni dónde, y no enlaza la Política de privacidad | A4, ya |
| LG-2 | P2 | El resumen incluye "conceptos", que pueden traer datos sensibles (salud, religión); la capa visible no los nombra | A4, ya |
| FP-1 | P2 | Mis ahorros en un mes pasado: la fila muestra el saldo al cierre de ese mes y la hoja abre con el de hoy. Vuelve el "parece un error" | B1, pronto |
| FE-2 / QA-3 | P2 | La prueba de escala no ve ternarios (34 casos en 12 archivos: ConfirmSheet 14/15 y 19/20, TabBar 10,5/11, SharedList, GroupParts 26/30…), ni `font-size` en CSS, ni radios como texto (`Sheet.tsx` `'28px 28px 0 0'`). `--radius-l` (24) y `--radius-xl` (32) siguen fuera de la escala | B4, pronto |
| FE-3 | P2 | Codemod 28 a 32 → 34 px en 16 archivos de números grandes, y 14→15 / 16→17 en filas densas: riesgo de textos cortados en teléfonos de 320 a 375 px con montos largos o en inglés | B3, pronto |
| FP-2 | P3 | "Lo que ya tenías" se evalúa contra el fin del mes mirado en Inicio y contra hoy en la hoja | B1 |
| FP-3 | P3 | "Mis ahorros = real" reemplaza la regla de Root del 2026-10-19 sin nota de decisión | B2 |
| UX-4 | P3 | Siguen cuatro tipos de encabezado de hoja (informe 2.5, F-5) | C1, lote 7 |
| UX-5 / FE-4 | P3 | `Button` solo lo usa `EmptyState`; `Notice` no lo usa nadie | C2 |
| FE-5 | P3 | Comentario viejo en `CloudConsent` (ai.1, "Tus datos") | A5 |
| R-10 | P3 | `CHANGELOG.md` repite números de versión (1.15.0 a 1.20.0 ya existían el 2026-10-12; 1.2.2 dos veces; dos `[Unreleased]`) y mezcla inglés y español | C3 |

Sin P0.

## Decisiones

### a) e2e 14 intermitente: **HACER YA. Es una carrera real de la app.**
`localRepository.deleteTransaction` hace tres escrituras sueltas, y la
lápida va en la última. La lista quita la fila con la primera, la prueba
recarga, y si la tercera no alcanzó a confirmarse el navegador la aborta. Al
arrancar, `materializeRecurringRules` no ve ni la fila ni la lápida y crea de
nuevo `ruleId:periodKey`. A una persona que borra y cierra la app enseguida le
pasa lo mismo. También pasa si entre la primera y la tercera escritura se
cruza una generación de recurrentes (cambio de mes, Análisis, pull de sync).

Arreglo (PATCH 1.20.1): `db.transaction('rw', [transactions, reminders,
deletions], …)` con la lápida primero, la selección en una sola transacción,
lo mismo en categorías y métodos, y una unitaria con fake-indexeddb. La e2e
14 no se toca: no se le agregan esperas ni reintentos.

### b) Consentimiento de IA plegado: **válido con un ajuste. Hacer ya (textos); NO hace falta mostrar siempre los 4 puntos.**
Informar por capas es aceptable si la capa visible tiene lo esencial para
decidir (Ley 1581 arts. 8, 9 y 12; Decreto 1377 de 2013). Hoy ya dice qué
sale, a quién, para qué y que es opcional. Hay que añadir tres cosas a la
vista:
- la palabra "conceptos": pueden revelar datos sensibles (art. 6);
- "Lo apagas cuando quieras en Ajustes › Step up AI.";
- un enlace a la Política de privacidad.

Que no entrenan modelos y "no es asesoría" pueden seguir plegados. No hace
falta subir `AI_CONSENT` (sigue `ai.2`), porque el tratamiento no cambia. Un
abogado debería revisar el texto final antes de crecer en usuarios.

### c) Codemod de tamaños: **HACER PRONTO. Revisar primero los números grandes que subieron a 34.**
El orden lo pone el riesgo de que algo se corte:
1. Inicio.
2. Cierre de quincena.
3. Tarjetas.
4. Mis ahorros.
5. Por pagar.
6. Suscripciones.
7. Compartidas y Viajes.
8. Ayúdame a ahorrar.
9. /revisar.
10. Entrar y alta inicial.

Después, las filas densas que pasaron de 14 a 15: Movimientos, la lista del
Buzón, Calendario y MiniCalendar, columnas de Presupuestos, Nuevo/Editar
(fichas).

Cómo: fotos con Playwright a 320×568 y 375×667, con montos ≥ $ 10.000.000 y
en inglés, revisadas a mano. En el mismo PR, cerrar los huecos de la prueba
(ternarios, CSS y radios como texto).

### d) Pendientes del informe: **prioridades distintas.**
- **Encabezado único de hojas (2.5): DEJAR PARA DESPUÉS, pero es el próximo
  lote de diseño (lote 7).** Es grande, va hoja por hoja con un
  `SheetHeader`, y ahora se nota más porque Editar y Nuevo ya siguen la regla.
- **Migrar a Button/Chip: DEJAR PARA DESPUÉS, de a poco.** Cada PR que toque
  una pantalla cambia sus botones y fichas; nada de un codemod grande. Hay
  que usar `Notice` o borrarlo. Cuando más de la mitad use `Button`, una
  prueba que avise de botones principales escritos a mano.
- **Selector de banco como hoja propia: NO HACER.** El `<select>` nativo con
  estilo es accesible, iOS lo conoce y la lista es corta.

### e) Mis ahorros con lo real también en meses futuros: **es coherente; MATIZAR en el próximo PR.**
El ahorro es un saldo, no un flujo del mes. Que la fila muestre lo que de
verdad tienes hoy, y que coincida con la hoja, es lo correcto, también al
mirar meses futuros. El matiz:
- En meses pasados hoy la fila muestra el cierre de ese mes y la hoja muestra
  hoy, así que no coinciden (FP-1). La fila debe mostrar **siempre el real de
  hoy**.
- La línea pequeña cambia según el mes que se mira: "+ $ X ahorrado en Oct"
  en uno pasado, "+ $ X planeado · $ Y al 31 Dic" en el actual o uno futuro.
  Así lo planeado al cierre del mes, que pedía la regla de Root del
  2026-10-19, sigue a la vista sin ser el número principal.
- Dejarlo escrito en `docs/CONTEXT.md` y avisar a Root (FP-3).

## Para Root, cuando vuelva
- La mesa reemplazó tu regla del 2026-10-19 ("Mis ahorros = planeado al
  cierre del mes"): ahora el número principal es lo real y lo planeado va en
  la línea pequeña. Si prefieres lo contrario, es un cambio de una línea.
- Tu aviso de hoy sobre los filtros que se mueven quedó como acción A2, para
  revisar en todas las filas de fichas, también donde no lo viste.

Detalle por experto en `01-` a `06-`; acciones en `99-action-items.md`.
