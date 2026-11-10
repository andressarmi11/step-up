---
tags: [consejo, step-up, audit, compartidas, diseno]
fecha: 2026-11-10
expertos: [ui-ux-design, frontend, finanzas-personales, risk-analyst]
previo: compartidas-fecha-deuda.md
---

# Mesa corta: diseño del "día en que se saldan"

Root ya aprobó construir los 3 pasos (próximo día de pago; `shared_groups.settle_day`
1–31 o nulo; "Le deberás"). Aquí solo se decide la UI. Revisado: mockup
`opciones.png`, `src/features/shared/GroupParts.tsx` (`Balances`, `SimplifySwitch`,
`OneCurrencySwitch`), `app-select` en `BankNoticesSection.tsx`, textos `shared.*`.

## Decisión: opción A, con ajustes
**ui-ux-design.** A es la única que sigue el patrón que ya existe: los ajustes de
la cuenta que valen para todos viven en la tarjeta de Saldos, uno debajo de otro,
con título en negrita, control a la derecha y ayuda gris. B mete una tarjeta y dos
controles (chips + select) para un solo dato: "Cada mes" sin día no significa nada,
así que los chips sobran. C esconde un ajuste que cambia el dinero en un enlace
azul dentro del Hero, que hoy solo muestra estado; además "Cambiar" necesita una
hoja aparte. A: un select nativo, cero teclado propio, Esencial.

**frontend.** A es un componente nuevo `SettleDaySwitch` (mismo `useSharedAction` +
`showToast` que `SimplifySwitch`), `<select className="app-select">` con 32 opciones.
Sin hojas ni estado local.

## Dónde va exactamente
- **No** anidado en `SimplifySwitch` (allí `OneCurrencySwitch` solo sale con
  simplificar encendido). El día aplica siempre, con o sin simplificar.
- Móvil: dentro de la misma tarjeta que `SimplifySwitch` (`Balances`, rama phone),
  como hermano después de él, separado con `marginTop: 12, paddingTop: 12,
  borderTop: 1px solid var(--line)`, igual que Todo en una moneda.
- Escritorio: justo después de `<SimplifySwitch group={group} desk />`, antes de la lista.
- Fila: `<label>` "Se saldan" (15px, 600) a la izquierda, select a la derecha,
  `minHeight: 44` (el select y la fila entera; regla táctil ≥44px). Ayuda debajo
  (12px, `--text-muted`), igual que las otras.
- `data-testid="shared-settle-day"` para el e2e.

## Textos finales
| clave | es | en |
|---|---|---|
| `shared.settleDay` | Se saldan | Settled on |
| `shared.settleDayAny` | Cuando sea | Whenever |
| `shared.settleDayN` | El día {day} | Day {day} |
| `shared.settleDayAnyHint` | Lo que debes o te deben cae en tus finanzas en tu próximo día de pago. Vale para toda la cuenta. | What you owe or are owed lands in your finances on your next payday. Applies to the whole account. |
| `shared.settleDayHint` | Lo que debes o te deben cae el día {day} en tus finanzas; un gasto de ese mismo día entra en ese pago. Si el mes no tiene día {day}, cae el último. Vale para toda la cuenta. | What you owe or are owed lands in your finances on day {day}; an expense on that same day goes into that payment. If the month has no day {day}, it lands on the last day. Applies to the whole account. |
| `shared.settleDaySet` (toast) | Ahora se saldan el día {day} | Now settled on day {day} |
| `shared.settleDayCleared` (toast) | Ahora se saldan cuando sea | Now settled whenever |

- La ayuda cambia según el valor (como `simplifyOnHint/OffHint`), así nunca dice
  "ese día" sin decir cuál. Ajuste sobre el mockup: el texto de A juntaba los dos casos.
- Todo empieza en mayúscula. "Le deberás a {cuenta}" / "{cuenta} te deberá" ya
  quedaron del paso 3; no se añaden más textos en Inicio.

## Comportamiento
- **Predeterminado: "Cuando sea"** (`settle_day` nulo). Las cuentas existentes y
  los clientes viejos siguen igual; un viaje no necesita día.
- **Toast al cambiar: sí**, como Simplificar y Una moneda, porque el cambio afecta
  a todos los miembros y mueve filas en Inicio de cada uno. Textos arriba.
- **Sin ConfirmSheet**: no es una acción destructiva, se deshace con el mismo select
  y no toca montos ni pagos (`_RULES`: "¿Seguro?" solo antes de acciones).
- Sin bloqueo (`locked`): cambiar el día no deja deudas cruzadas.
- Miembros que ya salieron no ven el control (como los otros switches).

## finanzas-personales
De acuerdo con A. El valor por defecto "Cuando sea" es el más honesto (cae cuando
el usuario tiene plata). La frase "un gasto de ese mismo día entra en ese pago"
recoge la decisión de Root y evita la duda más común. Mencionar "Vale para toda
la cuenta" es necesario: es el primer ajuste de dinero que uno cambia para otros.

## risk-analyst (al final)
| Riesgo | Cobertura |
|---|---|
| Un miembro cambia el día y a otro se le mueve la fila de quincena sin saberlo | Toast a quien cambia; el cambio entra en Historial de la cuenta si ya registra Simplificar (si no, anotarlo como pendiente, no bloquea). |
| Día 29–31 en meses cortos | Cae el último día del mes (texto y test: 31 en febrero → 28/29). |
| `quincenaKey` puesto a mano en la fila | Gana el usuario; el cambio de día no la mueve (test). |
| Montos | Cambiar el día solo cambia `date`; ids por mes y moneda estables (test: suma == neto de Saldos antes y después). |
| Cliente viejo | Ignora `settle_day` y sigue con el paso 1. |
| Valor fuera de rango | RPC valida miembro activo y `1..31 or null` (check en la migración). |

e2e `56-shared-accounts.spec.ts`: cambiar a "El día 10" muestra el toast, la ayuda
dice "el día 10" y la fila del mes sale en la quincena de ese día; volver a "Cuando sea".

**Veredicto de la mesa: aprobado el diseño A con los ajustes de arriba.**
