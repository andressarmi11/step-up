---
proyecto: step-up
fecha: 2026-11-10
experto: finanzas-personales
alcance: revisión de diseño 1.15.0 a 1.20.0 (PR #219, #220, #222, #223, #224, #225)
tags: [audit, diseno]
---

# Audit — Finanzas personales — Step Up

## Resumen
Los seis lotes no tocan cálculos de dinero, salvo qué número muestra la fila
"Mis ahorros" de Inicio (1.18.0). El cambio va en la buena dirección: ahorro
es un saldo, y el saldo es lo que de verdad tienes. Pero quedó a medias en los
meses pasados, y le da la vuelta a la regla de Root del 2026-10-19 sin dejarlo
escrito.

## Hallazgos

### P0
Ninguno.

### P1
Ninguno.

### P2
**FP-1 · En meses pasados vuelve la diferencia entre la fila y la hoja.**
`DashboardScreen.tsx` calcula `savedReal = savingsTotal(..., min(shownRange.to, today))`.
En un mes pasado la fila muestra el saldo al cierre de ese mes, y al tocarla
`PocketsSheet` (`usePocketEntries`) abre con el saldo de hoy. Es el mismo
"parece un error" que el informe 2.2 quería quitar. En meses futuros fila y
hoja coinciden (las dos muestran hoy).

**FP-2 · "Lo que ya tenías" se evalúa con fechas distintas.** Inicio aplica
`savingsOpening` cuando `shownRange.to >= savingsOpeningSince`; la hoja, cuando
`since <= today`. Si alguien pone "lo que ya tenías" con una fecha futura y
mira ese mes, la fila lo suma y la hoja no. Es un caso raro, pero es el mismo
problema.

### P3
**FP-3 · La regla de Root del 2026-10-19 (Inicio = planeado al cierre del mes)
quedó reemplazada sin nota de decisión.** El informe de diseño la dejó como
"Decisión de Root" (2.2, decisión 2), y el lote 4 eligió "real". Lo planeado
no se pierde (va en la línea pequeña y en la hoja como `planned`), pero hay
que dejarlo escrito en `docs/CONTEXT.md` y avisarle a Root.

## Lo que está bien
- Un solo número para el mismo concepto en el mes actual: se arregla D-6 de la
  auditoría del 2026-10-26.
- Lo planeado sigue visible ("+ $ X planeado"), así que no se pierde la
  intención de la regla de octubre.
- Cierre de quincena: "Más del doble de gasto" en vez de "203 % más" deja de
  asustar cuando la quincena anterior fue pequeña.
- Mercado de ejemplo con fecha de hoy: el día de pago ya no se ve vacío en la demo.

## Recomendaciones
- Decisión e): la fila muestra **siempre el real de hoy**, mire el mes que
  mire (el ahorro es un saldo, no un flujo del mes). La línea pequeña cambia
  según el mes que se mira: en un mes pasado "+ $ X ahorrado en Oct"; en el
  actual o uno futuro "+ $ X planeado · $ Y al 31 Dic". Así la fila y la hoja
  coinciden siempre y la regla del 2026-10-19 sigue viva en la línea pequeña.
  Es un PATCH pequeño en `DashboardScreen.tsx` (y que "lo que ya tenías" use
  `today`, como la hoja).
