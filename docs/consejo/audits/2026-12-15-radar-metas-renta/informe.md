---
project: step-up
type: audit
date: 2026-12-15
scope: diff 1.50.0 (radar de gastos, metas con fecha, resumen para la renta)
branch: claude/project-thread-t30b61
experts: [finanzas-personales, frontend, ui-ux-design, backend, security, legal, testing-qa, risk-analyst]
---

# Mesa de sabios: 1.50.0, Radar de gastos, Metas con fecha y Resumen para la renta

Revisión de solo lectura de `git diff origin/main -- src e2e` (23 archivos) y de las
capturas en `/mnt/project-files/radar-metas-renta/capturas/`. No se tocó código.

## Lo que está bien

- Número grande de Inicio y A-7: el diff no toca `domain/period/today.ts` ni `forecast`; el reparto escribe las mismas filas de ahorro que antes. Sin regresión.
- Mis ahorros sigue siendo acumulativo: `balance.ts` no cambia y `targetDate` solo añade texto.
- Sync: `supabase/pockets.ts` `toRow` reparte el objeto entero dentro de `data`, así que `targetDate` viaja sin migración. El backup lo valida con una regex ISO (`schema.ts:261`) y tiene prueba de ida y vuelta.
- `savePocket` quita la fecha si no hay meta, y `Suggested.tsx` crea bolsillos nuevos, así que no borra fechas.
- Los topes son exactos: 1.400 UVT es $ 69.719.000 (2025) y $ 73.324.000 (2026); 4.500 UVT es $ 224.096.000 y $ 235.683.000, con redondeo al mil. Coinciden con DIAN.
- `paysUntil`/`goalPace` son correctos para quincenas y pago mensual (comprobado a mano en la captura: 12 pagos hasta el 20 Jun da $ 200.000).
- Privacidad: todo se calcula en el teléfono; las claves `stepup.radar.*` se borran con `clearLocalDevice`. No sale ningún dato nuevo del teléfono, salvo `targetDate`, que va a la nube como el resto del bolsillo.
- Textos ES/EN completos y en mayúscula; el descargo dice "no es asesoría tributaria".

## Hallazgos

### P1

1. **Las metas cuentan un pago de menos en "Llegó tu pago"** (`src/features/pockets/goalPace.ts:15`, `src/features/dashboard/PaySplitSheet.tsx:46-49`). `paysUntil` solo cuenta el pago actual si hoy es exactamente el día de inicio del periodo. Si el pago llega o se reparte otro día (el e2e lo hace: salario el 14, hoy 15), el pago que se reparte queda fuera y la sugerencia sale inflada. En el e2e da 750.000 con 4 pagos cuando debería dar 600.000 con 5; con metas cercanas puede duplicarse.
   Arreglo: añadir a `goalPace`/`goalLine` un parámetro `from`. PaySplitSheet pasa `calculatePeriod(today, payDays).start` (cuenta el pago que se reparte). PocketsSheet cuenta solo los pagos futuros (desde el inicio del periodo siguiente), así no lo cuenta dos veces después de repartir. Actualizar `e2e/75-radar-goals-tax.spec.ts:55,61,62` y añadir un caso unitario de "reparto fuera del día de pago".
2. **La renta deja fuera cuotas largas** (`src/features/renta/TaxScreen.tsx:27`). La consulta llega hasta `year+2-12-31`, pero se admiten hasta 48 cuotas (`TransactionForm.tsx:623`). Una compra a 48 cuotas en diciembre pierde de la 25 a la 48, y "Consumos con tarjeta" y "Compras" salen bajos (falso negativo frente al tope).
   Arreglo: llevar el límite superior a `${year + 5}-01-31`, o leer las filas con `installmentGroupId` y filtrar por `purchaseDate`. Añadir una prueba unitaria con 48 cuotas.
3. **Los ingresos anotados son netos, el tope es sobre ingresos brutos** (`src/features/renta/renta.ts:65` y el texto `tax.disclaimer`). Un salario anotado tras salud, pensión y retención subestima "Ingresos" en un 8 a 10 % o más, y la barra verde da falsa tranquilidad.
   Arreglo: añadir al descargo, o como línea bajo Ingresos, "Si anotas tu salario neto, tus ingresos brutos son mayores (antes de descuentos de nómina)". Ver ★2.
4. **El descargo solo aparece al final** (`TaxScreen.tsx:128`; en las capturas `renta-*-despues` no se ve sin desplazar). Para un dato tributario, "orientativo" tiene que verse en la primera pantalla.
   Arreglo: añadir "Orientativo:" o una frase corta al `tax.lead` (ES/EN) y dejar el descargo largo abajo.
5. **Táctiles por debajo de 44 px**: "Ya lo vi" `minHeight: 36` (`RadarScreen.tsx:169`), años 2025/2026 `minHeight: 36` (`TaxScreen.tsx:83`), y "‹ Análisis" con `padding: 0` (`RadarScreen.tsx:164`, `TaxScreen.tsx:148`; el contenedor mide 44 pero el botón solo lo que mide el texto).
   Arreglo: `minHeight: 44` en los tres; en el enlace de volver, `minHeight: 44` y `paddingRight: 8`.
6. **Proceso**: falta `## [1.50.0] — 2026-12-15` en `CHANGELOG.md` (el diff solo toca package.json y su lock), y `graphify-out` sigue construido desde `bb9c4bce`. Es MINOR: correr Phone (WebKit) antes de `main`.
   Arreglo: añadir la entrada, ejecutar `graphify update .` y lanzar el workflow Phone.

### P2

7. **El aviso de Inicio no sale "máximo una vez por semana"** (`RadarScreen.tsx:81,88`). Aparece todos los días hasta que se toca, y abrir el radar desde Análisis no marca `seenOn`. El texto `radar.lead` promete otra cosa.
   Arreglo: llamar a `markRadarSeen` también en `RadarScreen` al montar y en "Ya lo vi". La regla final depende de ★3.
8. **"No lo volvemos a mostrar" no se cumple para el gasto hormiga** (`radar.ts:45`). La clave lleva el mes, así que reaparece el mes siguiente.
   Arreglo: cambiar `radar.hidden` según el tipo ("Listo, no te lo mostramos este mes" para hormiga) o quitar el mes de la clave. Ver ★4.
9. **Los títulos pueden empezar en minúscula** (`radar.ts:46,72`). `{name}` viene del concepto tal como se anotó ("rappi: 6 veces…").
   Arreglo: poner en mayúscula la primera letra de `name` en `findingTitle`.
10. **Las cuentas pendientes cuentan en el radar** (`radar.ts:30`). `everyday` admite estados distintos de `paid`, así que dos cuentas pendientes iguales el mismo día salen como "posible cobro doble".
    Arreglo: exigir `tx.status === 'paid'` en el caso `twice` (o en todo `everyday`).
11. **El porcentaje no coincide entre la entrada y la pantalla**: la entrada dice 10 % (`Math.floor`, `TaxScreen.tsx:45`) y la pantalla 11 % (`Math.round`, `:101`), como se ve en `analisis-b-light-despues` frente a `renta-a-light-grande-despues`.
    Arreglo: usar la misma función en los dos sitios, preferiblemente `floor`.
12. **i18n sin texto**: `TaxScreen.tsx:126` deja fijo `4.500 UVT =` con `toLocaleString('es-CO')`, y `:108` escribe `{pct} %` con espacio también en EN.
    Arreglo: crear la clave `tax.wealthUvt` y usar `formatPercent` o la clave `tax.pct` por idioma.
13. **Fecha de meta sin año** (`PocketsSheet.tsx:72`). "para el 20 Jun" es ambiguo si la meta es del año siguiente o de más adelante.
    Arreglo: mostrar el año cuando no sea el actual (`dateLabel(..., 'long')` o añadir "2027").
14. **iOS no tiene forma clara de quitar la fecha** (`PocketsSheet.tsx:564`). El `input type=date` no siempre muestra "Borrar".
    Arreglo: añadir un botón "Quitar fecha" (44 px) cuando `target` tenga valor.
15. **Entrar a `/analisis/renta` sin moneda COP** deja una pantalla vacía (`TaxScreen.tsx:29`, solo título y años).
    Arreglo: si `currency !== 'COP'`, mostrar un texto "Solo para cuentas en pesos colombianos", o redirigir a `/analisis`.
16. **"Ya lo vi" no se sincroniza** (localStorage). En otro teléfono el aviso vuelve a salir. Es aceptable para 1.50; hay que anotarlo en docs.
17. **Un cliente 1.49 que edite el bolsillo borra `targetDate`**, porque `savePocket` reconstruye el objeto y gana la última escritura. El riesgo es bajo y temporal.
    Arreglo: documentarlo en el CHANGELOG; en el futuro, que `savePocket` conserve `prev` y sobrescriba solo lo que cambia.
18. **Los ingresos incluyen préstamos recibidos y reembolsos anotados como ingreso.** Es aceptable como orientativo; conviene mencionarlo en el descargo junto con el punto 3.
19. **Indentación**: `AnalyticsScreen.tsx:691-692` usa sangría de 8 en lugar de 6. Es cosmético.
20. **Pruebas que faltan**:
    - EN de las tres pantallas.
    - `late`/`reached` en la interfaz.
    - Renta oculta con moneda ≠ COP.
    - El aviso de Inicio vuelve a los 7 días (`clock.setFixedTime` +7).
    - Cuotas que cruzan de año.
    - "Ya lo vi" + deshacer.
    - Texto grande en Radar/Renta (`axe` + tamaño táctil).
    - Un caso unitario de `twice` con estado pendiente.
21. **Ley 1581**: no hay datos nuevos sensibles. Conviene revisar que la política de privacidad mencione "metas y fechas de ahorro" entre los datos que se sincronizan. El enlace a DIAN es externo, con `noopener`; está bien.

## UI/UX (capturas, criterio unslop)

- Inicio: la fila del radar usa NowRow y encaja; sin ruido nuevo. "el 14 Dic" corta línea en 360 px, pero se lee.
- Análisis: Radar y Renta quedan **encima** del Balance y lo empujan por debajo de la mitad de la pantalla. Para quien no está cerca del tope, la fila de renta es ruido permanente (ver ★1).
- Renta: limpia y legible en claro y oscuro. La barra verde con 11 % sugiere "bien", cuando es neutro: usar `--text-faint` o neutro por debajo del 80 %.
- Radar: los rojos de "cobro doble" están bien justificados; el hormiga queda en tono neutro. Correcto.
- Repartir con Texto grande: "Para tu meta: $ 200.000" se parte en dos líneas; es aceptable.

## Risk-analyst (cierre)

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Un usuario no declara porque la app lo mostró lejos del tope (netos, cuotas cortadas, anotación incompleta) | Media | Alto (sanción DIAN, reputación) | P1-2, P1-3, P1-4; barra neutra; ★2 |
| Sugerencia de ahorro inflada vacía la quincena | Media | Medio | P1-1 (el botón ya se bloquea si se pasa del sobrante) |
| Falso "cobro doble" genera desconfianza | Baja | Bajo | P2-10 |
| Aviso diario en Inicio, fatiga | Media | Bajo | P2-7, ★3 |
| UVT 2027 sin cargar en 2027 | Alta (enero) | Bajo | Ya avisa con `tax.uvtOld`; anotar en OPERACION.md actualizar `UVT` cada diciembre |

Veredicto: se puede publicar después de cerrar los P1 1 a 6. Ningún P0.

## Decisiones de Root (★)

- ★1 ¿La entrada de Renta va siempre en Análisis, solo desde el 50 % u 80 % del tope, o solo en temporada (enero–octubre)? ¿Y va encima o debajo del Balance?
- ★2 Ingresos netos frente a brutos: ¿basta el aviso de texto, se baja el umbral de "Te acercas" (por ejemplo al 70 %), o se pregunta una vez "¿anotas tu salario neto?"
- ★3 La regla del aviso en Inicio: ¿se muestra un solo día por semana (se marca visto al mostrarlo) o se queda hasta que se toca?
- ★4 Gasto hormiga: ¿"Ya lo vi" lo oculta para siempre o solo ese mes? ¿Se pone un tope por compra (por ejemplo ≤ $ 50.000) para que el mercado semanal no cuente como "hormiga"?
- ★5 Año por defecto en Renta: ¿el año actual, o el anterior hasta que cierre el plazo de declarar (octubre)?
- ★6 Cuando ya hay un reparto anterior, ese reparto gana a la meta (`PaySplitSheet.tsx:53-55`), así que después del primer pago la sugerencia de la meta ya no prellena. ¿Debe ganar la meta cuando exige más que el reparto anterior?
