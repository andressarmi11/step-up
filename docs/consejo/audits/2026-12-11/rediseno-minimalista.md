# Auditoría de la mesa — Rediseño minimalista (1.41.0)

Fecha: 11 de Diciembre de 2026 · Rama `claude/project-thread-ma6blt` · Base main 1.40.1
Fuente de verdad: el prototipo "Step Up minimalista" del 10 de Diciembre.

## Cómo se revisó
Capturas a 390×844 de Inicio, Movimientos, Análisis, Ajustes y Perfil en los tres
estilos (Tarjeta, Al aire, Grafito), claro y oscuro; Entrar paso a paso en claro y
oscuro; Nuevo movimiento con sus páginas. `npm run check` (1.366 pruebas unitarias)
y las 327 e2e de chromium, isolation, cloud-sync y landing en verde.

## Por área
| Área | Expertos | Resultado |
|---|---|---|
| Producto | product-strategy, ux-research | Los 8 lotes salen en un PR; nada de lo que la app hacía se pierde. Pendientes para Root abajo. |
| Diseño | ui-ux-design, branding | Fiel al prototipo en A/B/C. Logo real y franja de 15 días en Entrar y en la web. Un texto en minúscula sola ("faltan 13 días") corregido. |
| Front | frontend, mobile, performance | Páginas dentro de la hoja con la misma altura (sin salto). Toques ≥ 44 px (e2e 76). Sin teclado propio, también en la web. |
| Datos y seguridad | backend, database, security | Sin migraciones. Entrar no pregunta al servidor si un correo existe (D1 de Root). "Es extra" crea la categoría Extra al usarla. |
| Textos y legal | content-copywriting, legal | Textos nuevos en ES y EN, con mayúscula; mes en mayúscula en la web. 18+ y términos siguen en Crear cuenta. |
| Calidad | testing-qa | e2e actualizadas (Continuar, Repetir, moneda en el símbolo, Dividir, resumen del Buzón, 1.41). Ninguna prueba borrada. |
| Riesgo (último) | risk-analyst | Sin P0 ni P1. Riesgo bajo: Phone (WebKit) se corre en GitHub antes del merge. |

## Hallazgos y estado
- P2 Texto suelto en minúscula bajo la franja de Inicio: arreglado.
- P2 `move.alreadySince` perdido al compactar ("Lo tenías desde…"): vuelve en el botón de fecha.
- P3 Textos sin uso (pestañas viejas de Entrar, notas de la tarjeta Hoy): borrados.

## Para que decida Root (no se tocaron)
1. "Cada día" y "Cada quincena (10 y 25)" en Repetir: el día a día necesita cambiar
   la regla `recurring_rules_interval_check` en Supabase (SQL que pega Root); la
   quincena se puede armar con dos repeticiones mensuales.
2. Perfil: el símbolo y el color se guardan en el teléfono; para que viajen a otros
   dispositivos hace falta una columna nueva en la nube. El apodo tampoco existe aún.
3. Moneda: hoy se elige con los mismos chips de siempre; el prototipo la mostraba
   como lista con nombre y tasa.
