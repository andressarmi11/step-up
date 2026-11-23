---
proyecto: step-up
fecha: 2026-11-23
tipo: mesa de sabios, revisión de lo construido (1.34.0)
expertos: [ui-ux-design (senior), ux-research, product-strategy (PM/PO), finanzas-personales, testing-qa, risk-analyst]
---

# Revisión final sobre la app real

Capturas de la app construida, con los datos de Root (Mastercard Black, corte
15, pago 2), en claro y oscuro: `real/1` a `real/4`.

| # | Experto | Revisa | Resultado |
|---|---|---|---|
| F-1 | ui-ux-design | Eco gris con tarjeta en anillo punteado, monto en gris de subtítulo, "Se paga el 2 Dic ›" en el color de la quincena del pago | ✅ Se lee distinto sin parecer roto; contraste AA en claro y oscuro. |
| F-2 | ui-ux-design | Encabezado del día: "EN TARJETA $86.460" en gris y "2 DIC · PAGO MASTERCARD BLACK" en ocre | ✅ Coherente con Esencial (sin líneas extra). |
| F-3 | ux-research | Tocar la tarjeta del eco de Playstation | ✅ Cambia a Dic 2026, abre la Quincena del 25 y deja la fila del 2 Ene en pantalla, resaltada; aparece el botón de volver a hoy. |
| F-4 | ux-research | Marcar Amazon y luego Playstation (la última del extracto) | ✅ Amazon se marca sin preguntar; Playstation abre "¿De qué cuenta salió el pago?" con "Solo marcar pagado". |
| F-5 | product-strategy | Contador del mes "8 movimientos −$3.235.585" | ✅ Suma lo que se paga en noviembre (sin ecos): cuadra con los Restantes. |
| F-6 | finanzas-personales | Restante de cada quincena antes y después | ✅ No cambia; en la Quincena del 25 ahora se ve el extracto de $169.785. |
| F-7 | testing-qa | Tests | ✅ 6 unitarios nuevos (groupByPeriod), 5 de closesStatement, 1 e2e nueva en 18; 66 e2e de tarjeta y movimientos en verde (Chromium). |
| F-8 | risk-analyst | Datos, sincronización, servidor | ✅ Sin migración, sin redeploy, sin campos nuevos. Se revierte con un PR. |
| F-9 | ui-ux-design | El aviso "Marcado como pagado" de la compra anterior se queda unos segundos sobre la hoja de cuenta | P3, no bloquea: es el aviso de siempre y se va solo. Queda anotado. |

Veredicto: **aprobado por todos**.
