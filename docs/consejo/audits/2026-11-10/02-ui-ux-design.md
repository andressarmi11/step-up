---
proyecto: step-up
fecha: 2026-11-10
experto: ui-ux-design (incluye accesibilidad)
alcance: revisión de diseño 1.15.0 a 1.20.0
tags: [audit, diseno, a11y]
---

# Audit — Diseño UX y accesibilidad — Step Up

## Resumen
Los lotes 1 a 6 cumplen lo que pedía el informe en las prioridades 1 y 2: el
Buzón sin recuadro verde, Movimientos que llega antes a la lista, Editar igual
a Nuevo, Inicio con dos pastillas, un solo azul para la acción principal y los
estados vacíos iguales. El lenguaje visual quedó más parejo. Lo que falta es
de sistema (encabezado de hojas, adoptar Button/Chip), y hay que comprobar el
codemod de tamaños en un teléfono.

## Hallazgos

### P0
Ninguno.

### P1
Ninguno.

### P2
**UX-1 · Las filas de fichas pueden bloquear el scroll vertical de la
pantalla.** El arreglo de 1.20.0 ("las fichas ya no se mueven hacia arriba y
abajo") pone `overflowY: 'hidden'` **y** `touchAction: 'pan-x'` en las filas de
filtros (Movimientos, Recurrentes, Presupuestos, y `.chip-row` en
`src/styles/index.css:288`). Con `pan-x`, un gesto vertical que empieza sobre
las fichas no hace scroll a la pantalla ni activa el gesto de recargar. Con
`overflowY: hidden` y `overscroll-behavior-x: contain` ya basta para que la
fila no se mueva sola. Root avisó hoy que "eso se mueve y no debería, quizás
pase en otros lados": hay que revisarlo en un iPhone en todas las filas.
`ReminderChips.tsx:42` sigue con `overflowX: auto` sin `overflowY: hidden`
(fichas de aviso en Nuevo y Editar), así que ahí todavía puede moverse.

**UX-2 · "Saber más" del aviso de IA no sigue el patrón de abrir y cerrar.**
`AssistantChat.tsx` (`CloudConsent`): el botón tiene `aria-expanded={false}`
fijo y desaparece al tocarlo. El foco se pierde (vuelve al `body`), no hay
forma de plegar otra vez y el lector de pantalla nunca oye "expandido". El
área táctil es de 36 px de alto (la guía es 44). `settings/ui.tsx:29` tiene el
mismo patrón para las notas largas de Ajustes.

**UX-3 · Hay que mirar el codemod de tamaños pantalla por pantalla** (decisión
c): se ve en `03-frontend.md` y en el RESUMEN.

### P3
**UX-4 · Quedan cuatro tipos de encabezado de hoja** (informe 2.5, F-5 de la
auditoría 1.3.0). Ahora se nota más porque Editar y Nuevo ya siguen la regla
"Cancelar arriba, botón principal abajo" y las demás hojas no.

**UX-5 · `Button` solo lo usa `EmptyState`, y `Notice` no lo usa nadie.** Sin
adopción, en un mes volverán a convivir tres estilos de botón (F-14).

**UX-6 · El selector de banco sigue siendo un `<select>` nativo con estilo.**
Para una lista corta de bancos en iOS, el nativo es accesible y conocido. El
consejo no lo ve como problema.

## Lo que está bien
- Buzón: la quincena va en la ficha de fecha y los avisos solo salen cuando
  hay algo que decir. El modo oscuro mejora (desaparece el verde oscuro).
- Movimientos al seleccionar: la barra tapa la de pestañas y su +, así no hay
  dos acciones flotando. Solo "Marcar pagados" va en azul.
- Los menús "⋯" de Editar y del Buzón tienen `aria-haspopup="menu"` y
  `aria-expanded` que cambia. Las pastillas de Inicio y "Ver por día" también.
- La ayuda de deslizar sale solo en las tres primeras visitas.
- Rojo solo para borrar, y verde solo para ingresos y estados terminados:
  ahora el color sí dice algo.

## Recomendaciones
1. Ya: quitar `touch-action: pan-x` de las filas de fichas (dejar
   `overflowY: hidden` y `overscroll-behavior-x: contain`), poner lo mismo en
   `ReminderChips`, y probar en un iPhone el scroll vertical empezando sobre
   las fichas en Movimientos, Recurrentes, Presupuestos, Nuevo/Editar y
   Análisis.
2. Ya: "Saber más" con `aria-expanded` que cambia, que se pueda plegar y con
   44 px de alto. Al abrir, el foco pasa a la lista.
3. Siguiente lote: encabezado único de hojas (2.5) con un componente
   `SheetHeader`, migrando de a una hoja.
4. Siempre: cada vez que un PR toque una pantalla, cambia sus botones por
   `Button` y sus fichas por `Chip`. Nada de un codemod grande.
