# Opinión de PM y PO (consejo: product-strategy y finanzas-personales) · 2026-10-26

## 1. Las 4 decisiones de la auditoría

| # | Pregunta | Recomendación | Por qué |
|---|---|---|---|
| A2 | Si no abres la app durante un periodo entero, ¿el saldo a favor se pierde? | **Encadenarlo**, con un tope de 6 periodos | La plata no debería desaparecer por no abrir la app. El tope evita llenar el historial si alguien vuelve después de un año. |
| B4 | ¿Cualquier miembro puede borrar un gasto que anotó otro? | **Solo quien lo creó.** Los demás ven "Solo X puede borrarlo". | Ya funciona así para editar. Borrar algo ajeno sin aviso rompe la confianza en una cuenta de plata compartida. |
| A6 | En Trimestre, ¿los presupuestos usan las mismas fechas que el resto? | **Dejarlo como está y aclararlo** con una línea en la tarjeta: "Presupuestos por mes de pago". | Los presupuestos son por mes de pago en toda la app. Cambiarlos solo en Trimestre crearía una tercera regla. |
| D-8 | ¿Se puede borrar la cuenta con deudas compartidas sin saldar? | **Bloquearlo igual que salir de una cuenta compartida:** "Primero salda con X", con un enlace a esa cuenta. | Es la misma regla que ya existe al salir. Si no, la otra persona se queda con una deuda que nadie va a pagar. |

## 2. Idea: el día de pago real (día hábil)

**Sí se puede, sin internet y sin costo.** Los festivos de Colombia se pueden calcular: los fijos, los que la Ley Emiliani pasa al lunes y los que dependen de la Semana Santa. Ejemplos: el 25/10/2026 es domingo, así que pagan el viernes 23. El 25/12/2026 es viernes pero es Navidad, así que pagan el jueves 24.

### Cómo lo organizaría el PO

**La pregunta correcta no es "¿trabajas los fines de semana?"**, porque lo que importa es cuándo paga la empresa, no cuándo trabajas tú. Yo preguntaría esto:
> "Si tu día de pago cae en fin de semana o festivo, ¿cuándo te pagan?"
> · Ese mismo día · **El día hábil anterior** (lo más común en Colombia) · El día hábil siguiente

**Dónde va la pregunta:** en Ajustes > Días de pago y en la configuración inicial, justo después de elegir los días. El valor por defecto es "Ese mismo día", así que nadie ve un cambio hasta que lo elige.

**Qué cambia en la app:**
1. **El periodo empieza el día real del pago.** Si te pagan el 23, la quincena "del 25" empieza el 23, porque desde ese día ya gastas esa plata. Si no, lo que gastes el 23 y el 24 con el sueldo nuevo cuenta en el periodo viejo.
2. **El ingreso repetido del sueldo cae ese día.**
3. **"Faltan N días" y los recordatorios usan la fecha real.**

**Fases:**
- **Fase 1 (menor, 1.4.0):** la pregunta, el calendario de festivos de Colombia (`domain/dates/holidays.ts`, con pruebas por año) y los periodos y el sueldo movidos al día real.
- **Fase 2:** la misma opción en cualquier repetido ("si cae en festivo, pagar antes o después"), para arriendo, servicios y tarjetas. Las fechas límite de los bancos también se corren.
- **Fase 3 (si un día salen las tiendas fuera de Colombia):** festivos de otros países.

**Riesgos que ve el PM:**
- Al activarlo, los movimientos del 23 y el 24 de meses pasados se mueven de periodo. Propuesta: aplicarlo solo desde el periodo actual hacia adelante.
- Toca el cálculo del saldo a favor. Conviene hacerlo **después** de arreglar A1 (que el saldo a favor se recalcule), para no sumar dos cambios sobre el mismo número.

**Prioridad:** P2, una mejora importante. No hay nada roto hoy, pero mejora mucho la confianza en el número de "Te queda" cuando cobras antes. Va después de los críticos de la auditoría.
