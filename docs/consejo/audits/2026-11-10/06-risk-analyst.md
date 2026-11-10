---
proyecto: step-up
fecha: 2026-11-10
experto: risk-analyst (siempre al final)
alcance: integra 01 a 05
tags: [audit, riesgos]
---

# Audit — Risk analyst — Step Up

## Resumen
La revisión de diseño baja riesgo de producto: hay menos ruido, un solo azul
y el mismo número de ahorro. No mete riesgos de datos: no toca esquema, sync
ni push. El único riesgo serio es **anterior**: el borrado no atómico (QA-1),
que la e2e 14 destapó. El resto son riesgos de pulido que crecen si no se
cierran pronto: huecos en la prueba de escala, componentes sin adoptar y
filas de fichas en iPhone.

## Top 10 (impacto × probabilidad)

| # | Riesgo | Impacto | Prob. | Mitigación |
|---|---|---|---|---|
| 1 | Un recurrente borrado reaparece (QA-1) y se sube a la nube | Alto | Baja | Borrado atómico con la lápida primero (1.20.1) |
| 2 | El scroll vertical se traba sobre las filas de fichas en iPhone (UX-1) | Medio | Media | Quitar `pan-x` y probar en un dispositivo |
| 3 | Montos grandes cortados a 34 px en teléfonos estrechos (FE-3) | Medio | Media | Fotos a 320/375 px con montos largos y en inglés |
| 4 | La escala se vuelve a romper por los huecos de la prueba (FE-2) | Bajo | Alta | Ampliar la prueba (ternarios, CSS, radios como texto) |
| 5 | Reclamo por consentimiento de IA poco informado (LG-1/LG-2) | Alto | Baja | Frase de revocar, "conceptos" y enlace a la política |
| 6 | Mis ahorros vuelve a "parecer un error" en meses pasados (FP-1) | Medio | Media | Fila = real de hoy siempre; la línea pequeña según el mes |
| 7 | Root no reconoce el cambio de su regla del 2026-10-19 (FP-3) | Bajo | Media | Nota de decisión en `docs/CONTEXT.md` y aviso a Root |
| 8 | `Button`/`Notice` sin usar: vuelven tres estilos de botón (UX-5) | Bajo | Alta | Migrar al tocar cada pantalla; prueba guía más adelante |
| 9 | Cuatro encabezados de hoja (2.5) | Bajo | Cierta | Lote 7: `SheetHeader` |
| 10 | Versiones repetidas en `CHANGELOG.md` (1.15.0 a 1.20.0 ya existían el 2026-10-12; 1.2.2 dos veces; dos `[Unreleased]`) | Bajo | Media | La próxima MINOR fuera de lo ya usado, o una nota en el CHANGELOG |

## Pre-mortem
- **6 meses:** "Borré el gimnasio y volvió": tres reportes, y la confianza en
  los números cae. Señal temprana: la e2e 14 falla a veces en CI. Hoy ya pasa
  en local.
- **6 meses:** en iPhone SE el número grande de Inicio sale en dos renglones.
  Señal: capturas de usuarios o de la tienda.
- **12 meses:** la app vuelve a tener 20 tamaños de letra porque los ternarios
  y el CSS no los ve nadie. Señal: la prueba pasa, pero el informe de la
  próxima revisión vuelve a contar más de 6.
- **12 meses:** una queja ante la SIC porque el aviso de IA no decía cómo
  retirar el consentimiento. Señal: preguntas de soporte del tipo "¿cómo apago
  la IA?".
- **24 meses:** el sistema de diseño existe solo en el papel (`Button` en una
  pantalla de 80). Señal: PR nuevos con `style={{ borderRadius: 14, … }}`
  escritos a mano.

## Mapa por categoría
- Datos e integridad: 1.
- UX móvil: 2, 3, 6.
- Deuda de sistema: 4, 8, 9.
- Legal: 5.
- Gobierno y proceso: 7, 10.

## Veredicto del integrador
Se aprueba la revisión de diseño. Antes del próximo lote de diseño, sale un
PATCH 1.20.1 con QA-1, UX-1 (sin `pan-x` y ReminderChips), UX-2 y LG-1/LG-2.
FP-1 y FE-2/FE-3 van en el PR siguiente. El encabezado único (2.5) es el lote 7.
