---
proyecto: step-up
fecha: 2026-11-10
experto: frontend (con notas de mobile)
alcance: revisión de diseño 1.15.0 a 1.20.0
tags: [audit, diseno, frontend]
---

# Audit — Frontend — Step Up

## Resumen
Los cambios son de presentación: 116 archivos en `src`, +1295/−918, sin tocar
el esquema, la sincronización ni `pushText`. No hace falta redesplegar la Edge
Function: `pushText.gen.js` se regeneró, pero solo por claves que no son
push, y ni `inbox.push*` ni `pushText.ts` cambiaron. La prueba de escala es
una buena idea, pero tiene huecos por donde ya se cuelan tamaños fuera de la
lista.

## Hallazgos

### P0
Ninguno.

### P1
**FE-1 · Borrar un movimiento no es atómico; un recurrente puede reaparecer.**
Viene de antes de hoy y lo destapa la e2e 14. Ver `04-testing-qa.md` (QA-1),
que es donde se analiza.

### P2
**FE-2 · La prueba `typeAndRadiusScale.test.ts` no ve:**
- Ternarios: `fontSize: cond ? 14 : 15`. Hay 34 casos fuera de la lista en 12
  archivos, entre ellos `ConfirmSheet.tsx:96,135` (14/15 y 19/20, el
  componente que tocó 1.19.0), `TabBar.tsx:91` (10,5/11, en todas las
  pantallas), `SharedList.tsx` (11/12, 14/15, 18/19), `GroupParts.tsx:43`
  (26/30), `PlanCard.tsx`, `HelpMeSaveScreen.tsx`, `BudgetColumns.tsx`,
  `TransactionForm.tsx` y `Forms.tsx`.
- CSS: `font-size` de 11, 14, 16, 18, 20 y 30 px en `src/styles/*.css`.
- Radios escritos como texto: `'28px 28px 0 0'` en `Sheet.tsx:46` (la hoja
  base de toda la app) y `'22px 22px 0 0'` en `GlassSheetsSection.tsx:32`.
- Tokens: `--radius-l: 24px` y `--radius-xl: 32px` siguen definidos fuera de
  la escala, aunque nadie los usa.

**FE-3 · Riesgo de textos cortados por el codemod (decisión c).** Los números
grandes de 28 a 32 px subieron a 34 en 16 archivos: Inicio, Cierre de
quincena, Tarjetas, Mis ahorros, Por pagar, Suscripciones, Compartidas,
Viajes, Ayúdame a ahorrar, /revisar, Entrar, Alta inicial, Consentimiento y
el encabezado de Ajustes. En COP un monto como "$ 12.345.678" a 34 px en un
teléfono de 320 a 375 px se puede salir o partir en dos renglones. Los 14→15
y 16→17 aprietan las filas densas: Movimientos, la lista del Buzón,
Calendario/MiniCalendar, las columnas de Presupuestos, ChartManager y las
fichas de Nuevo/Editar.

### P3
**FE-4 · Código muerto y adopción:** `Notice.tsx` no se importa en ningún lado
y `Button` solo lo usa `EmptyState`. El aviso de IA, ConfirmSheet y el Buzón
siguen con botones escritos a mano.

**FE-5 · Comentario viejo en `CloudConsent`:** dice "records consent ai.1" y
"Ajustes › Tus datos", pero hoy son `ai.2` y Ajustes › Step up AI.

## Lo que está bien
- `Button` con cuatro variantes y `buttonStyle()` exportado, para usarlo sin
  cambiar de componente.
- La prueba de escala sigue el modelo de la de colores sueltos y excluye la
  landing con razón.
- Los textos nuevos están en `texts.es.ts` y `texts.en.ts`.
- La e2e de áreas táctiles se arregló para typecheck (`Array.from`) en vez de
  apagarla.

## Recomendaciones
1. Ya (PATCH, FE-1): el borrado dentro de una transacción Dexie y la lápida
   primero (código en QA-1).
2. Pronto (PR de pruebas y sistema): ampliar la prueba para que lea también
   los dos lados de un ternario (`/fontSize: [^,}]*?\b(\d+(?:\.\d+)?)\b/`), los
   `font-size` de los `.css` y los radios escritos como texto. Arreglar los
   34 casos (ConfirmSheet primero) y borrar `--radius-l/-xl` o llevarlos a la
   escala.
3. Ya: una pasada visual automática con Playwright a 320×568 y 375×667, con
   montos largos (≥ $ 10.000.000) y en inglés, de las pantallas de FE-3.
   Basta con fotos para revisarlas a mano; no hace falta prueba de regresión
   visual todavía.
