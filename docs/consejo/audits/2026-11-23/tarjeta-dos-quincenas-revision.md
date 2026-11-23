---
proyecto: step-up
fecha: 2026-11-23
tipo: mesa de sabios, revisión antes de construir
expertos: [ui-ux-design (senior), ux-research, product-strategy (PM/PO), finanzas-personales, risk-analyst]
alcance: compra con tarjeta en dos quincenas, con D1 A, D2 A y D3 A (Root, 2026-11-23)
---

# Revisión del diseño antes de construir

Root aprobó las tres recomendaciones y pidió que el diseño pase por UI/UX
senior y por PM/PO antes de construir, y otra vez al final.

## UI/UX senior (ui-ux-design + ux-research)

| # | Sev. | Hallazgo | Qué cambia |
|---|---|---|---|
| UX-1 | P1 | La línea extra bajo la quincena ("3 compras en tarjeta · $622.588 · se pagan después") repite lo que ya dice cada día y suma ruido. Esencial pide una sola fuente por dato. | **Se quita.** Lo dice el encabezado del día: "En tarjeta $86.460". |
| UX-2 | P1 | "Se paga el 2 Dic · Quincena del 25 ›" se parte en dos líneas en un teléfono de 375 px. | **"Se paga el 2 Dic ›"**, en el color de la quincena donde se paga (azul la del 10, ocre la del 25). El color ya dice cuál es. |
| UX-3 | P1 | El ícono de tarjeta en el lugar del círculo invita a tocarlo. Si no hace nada, parece roto. | Tocarlo **lleva a la fila del pago** (cambia de mes si hace falta) y la resalta un momento. Nombre para lector de pantalla: "Se paga el 2 Dic. Ir a donde se paga". |
| UX-4 | P2 | El eco gris tiene que leerse bien en oscuro. | Monto y nombre en `--text-muted` (el mismo gris de los subtítulos, que ya pasa contraste AA), nunca en `--text-faint`. |
| UX-5 | P2 | En modo selección, el eco y la fila de pago son el mismo movimiento: elegir los dos lo contaría dos veces. | En modo selección **el eco no se puede elegir** (sale atenuado); se elige la fila de pago. |
| UX-6 | P2 | Si dos tarjetas se pagan el mismo día, "Pago Mastercard Black" se queda corto. | Un día con una tarjeta: "2 Dic · Pago Mastercard Black". Con dos o más: "2 Dic · Pago de tarjetas". |
| UX-7 | P3 | En "Todos", el eco de una compra ya pagada debe decir que está pagada sin parecer marcable. | Subtítulo "Pagado · extracto del 2 Dic", sin círculo. |

## PM/PO (product-strategy)

- **Valor:** responde la pregunta que más le cuesta a la app explicar ("¿por
  qué me queda esto?"). El Restante ya era correcto; ahora se ve de dónde sale.
  Es una función nueva y compatible: **MINOR, 1.34.0**.
- **Riesgo de negocio bajo:** no toca datos, sincronización ni servidor; no
  hay migración ni redeploy. Si algo no gusta, se revierte con un PR.
- **Alcance cerrado:** solo Movimientos (lista del teléfono y tabla de
  escritorio). Inicio, Calendario, Análisis, Tarjetas y Buzón quedan igual.
- **Sin tutorial:** el texto "Se paga el 2 Dic ›" se explica solo; un aviso
  extra sería ruido.
- **Contador del mes** ("11 movimientos", +/−): cuenta lo que sale de tu
  bolsillo en ese mes, o sea las filas de pago y no los ecos (D3). Así el −
  del encabezado y los Restantes hablan del mismo dinero.
- **D2:** al marcar la **última** compra pendiente de un extracto sale la
  misma hoja que en Tarjetas ("¿De qué cuenta salió?" + "Solo marcar
  pagado"). Si ese extracto ya tiene su "Pago tarjeta", no vuelve a
  preguntar. Marcar en grupo (selección) no pregunta, como hoy.

## Finanzas y riesgos

- **finanzas-personales:** el día de pago suma las compras (ahí sale la
  plata) y el día de compra no. Cuadra con el Restante de las dos quincenas.
  El monto del "Pago tarjeta" es el total del extracto (`statementTotal`,
  que ya descuenta un abono parcial).
- **risk-analyst:** tests obligatorios: (1) Restante y "Te queda" no cambian
  con el eco; (2) una compra movida a mano de quincena sale una sola vez;
  (3) buscar la muestra una vez; (4) el neto del día no suma el eco; (5) la
  última compra pregunta la cuenta y la penúltima no.

## Veredicto

Aprobado para construir con los cambios UX-1 a UX-7. El mockup
(`mockups.html`) se deja como estaba aprobado por Root; los ajustes van
directo a la app y se revisan con capturas reales al final.
