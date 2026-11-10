---
proyecto: step-up
fecha: 2026-11-10
experto: testing-qa
alcance: revisión de diseño 1.15.0 a 1.20.0 y e2e 14 intermitente
tags: [audit, qa]
---

# Audit — Testing y QA — Step Up

## Resumen
Las e2e se pusieron al día con cada lote (menú "⋯" de Editar, botón Viajes,
consentimiento `ai.2`, pastillas de Inicio en 51/67) y no se borró ninguna.
La falla intermitente de `e2e/14-deleted-recurring-stays-deleted` **es una
carrera real de la app**, no de la prueba. Viene de antes de hoy.

## Hallazgos

### P0
Ninguno.

### P1
**QA-1 · Borrar un movimiento escribe la lápida al final y fuera de una
transacción.**

`src/data/local/localRepository.ts`:
```ts
deleteTransaction: async (id) => {
  await db.transactions.delete(id);                                 // 1. se va la fila → la lista se actualiza
  await db.reminders.where('transactionId').equals(id).delete();    // 2.
  await deleteWithTombstone('transactions', id);                    // 3. recién aquí la lápida
},
```
`TransactionsScreen` borra la selección con `for (...) await deleteTransaction(id)`.

Qué pasa en la prueba: el paso 1 se confirma, la lista en vivo quita la fila y
`toHaveCount(0)` pasa. La prueba recarga enseguida. Si la recarga llega antes
de que se confirme el paso 3, el navegador aborta esa escritura y la lápida no
queda guardada. Al arrancar, `materializeRecurringRules()` no encuentra la
fila en `existing` ni su id en `deletedIdsOf(...)`, y vuelve a crear
`ruleId:periodKey`. A veces pasa y a veces no, según cuánto tarde IndexedDB.

Por qué es de la app y no solo de la prueba: lo mismo le pasa a una persona
que borra un recurrente y cierra la PWA o la app enseguida (en iOS es muy
común deslizar para cerrar). También pasa si entre el paso 1 y el 3 corre otra
generación de recurrentes: al cambiar de mes, al volver Análisis o con un
pull de sync que cambia una regla y borra la caché `covered`. La ventana es de
milisegundos, así que es poco probable, pero el efecto es el peor para la
confianza: "borré el arriendo y volvió". Y una vez generada, la copia se sube
a la nube.

El mismo patrón (borrar y después escribir la lápida, en pasos separados)
está en `deleteCategory` y en el borrado de métodos de pago
(`localRepository.ts:85,106`).

Arreglo (PATCH):
```ts
deleteTransaction: (id) => db.transaction('rw', [db.transactions, db.reminders, db.deletions], async () => {
  await db.deletions.put(makeTombstone('transactions', id, new Date().toISOString()));
  await db.transactions.delete(id);
  await db.reminders.where('transactionId').equals(id).delete();
}),
```
Además, borrar la selección en una sola transacción, y lo mismo para
categorías y métodos. `materialize` lee `existing` antes que las lápidas, así
que con el borrado atómico ningún orden de llegada lo resucita.

Prueba: una unitaria (Vitest + fake-indexeddb) que dispare
`materializeRecurringRules()` mientras corre `deleteTransaction()` y compruebe
que la lápida y el borrado llegan juntos. La e2e 14 se queda como está, sin
esperas extra: con el arreglo deja de fallar a veces.

### P2
**QA-2 · No hay prueba de la regla de UX-1:** el scroll vertical sobre las
fichas. Playwright puede hacer un `touchscreen` swipe vertical que empiece
sobre la fila de filtros y comprobar que la página bajó.

**QA-3 · La prueba de escala tiene huecos** (FE-2): hoy pasa en verde con 34
tamaños fuera de la lista.

### P3
**QA-4 · No hay fotos de pantallas estrechas** después del codemod (FE-3).

## Lo que está bien
- La e2e 14 explica en comentarios por qué espera cada cosa y fija la fecha.
- El arreglo de la prueba de áreas táctiles se hizo en el código de la
  prueba, sin bajar el umbral.
- `amberOnlyForQuincena` volvió a verde en 1.15.0.

## Recomendaciones
1. Ya: QA-1 con su prueba unitaria, en su propio PR de PATCH (1.20.1).
2. Con el PR de sistema: QA-2 y QA-3.
3. Repetir la e2e 14 unas 20 veces seguidas (`--repeat-each=20`) antes y
   después del arreglo, para confirmar el diagnóstico.
