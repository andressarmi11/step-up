# Step up: Mensajes de confirmación (móvil)

> **Alcance:** solo interfaz. No cambia la lógica de dominio. **Prototipo de referencia:** `docs/prototipo/Step Up Dialog.dc.html` (turnos 1 y 2). Tokens y reglas de `REFACTOR-INDIGO.md` (mayúscula inicial, sin hex sueltos, Instrument Sans).

## 1. Componente `ConfirmSheet`

Dos formatos, mismos tokens:

- **Hoja inferior** (por defecto): flotante a 10 px de los bordes, radio 28, `surface` con borde `lines`, asa de 36×4, fondo atenuado `rgba(0,0,0,.6)`. Contenido: ícono opcional (círculo 44 con el tono al 14 %), título 20 px/700, texto 14 px en `muted`, tarjeta de resumen opcional, botones.
- **Diálogo centrado**: solo para salir con datos sin guardar. Márgenes de 24 px, radio 24, título 19 px, botones de 46 px.

Botones: píldora de 50 px, **Cancelar a la izquierda** (`sunken` con borde) y la acción a la derecha (flex 1.3). Con tres opciones (descartar), se apilan: principal, secundaria y "Cancelar" como texto.

Color de la acción según el tono:
| Tono | Uso | Token |
|---|---|---|
| Rojo | Elimina o pierde datos | `neg` |
| Azul | Mueve dinero o cambia algo reversible | `q10` |
| Ámbar | Recalcula o restablece | `q25` |

**Tarjeta de resumen** (`sunken`, filas "etiqueta … valor", valor en `pos`/`neg`/`q25` solo si tiene significado): se usa cuando la acción cambia un saldo o una cifra.

Reglas:
- El texto dice qué se pierde o cambia, en una o dos frases. Usar **"saldo disponible"** (no "Te queda") al hablar del efecto en el saldo.
- Los textos de acción repiten el verbo ("Eliminar", "Sacar $ 300.000", "Eliminar 5"). Nunca "Aceptar".
- Tocar el fondo o Cancelar cierra sin efecto. El foco inicial queda en Cancelar en acciones rojas.
- No confirmar acciones reversibles o de bajo riesgo (guardar, anotar, marcar pagado simple): usar aviso con "Deshacer".

## 2. Dónde va cada confirmación

| Pantalla | Acción | Tono | Ref. |
|---|---|---|---|
| Movimientos, Inicio, compartido | Eliminar movimiento | Rojo | 1a |
| Movimientos (selección) | Eliminar varios: cantidad, gastos, ingresos y efecto en el saldo | Rojo | 1f |
| Nuevo movimiento · Ahorro | Sacar de Mis ahorros: ahorro antes → después en rojo | Azul | 1b |
| Por revisar | Descartar: opciones "Solo este movimiento" / "Descartar siempre" / "Cancelar". Texto: "No se tiene en cuenta este movimiento." | Azul | 1c |
| Por revisar | Segundo paso solo si elige "Descartar siempre": "No se anota este gasto y la app no volverá a preguntar por este comercio." | Rojo | 1c |
| Nuevo movimiento, gráfico, presupuesto | Salir con datos sin guardar (diálogo centrado) | Rojo | 1d |
| Inicio, Falta este mes | Marcar pagado un recurrente de ahorro: ahorro antes → después y efecto en el saldo | Azul | 2a |
| Cuentas compartidas | Liquidar cuenta: quién debe y saldo que queda | Azul | 2b |
| Cuentas compartidas | Eliminar cuenta: saldo pendiente | Rojo | 2c |
| Cuenta compartida | Quitar miembro: lo que debe y saldo que queda | Rojo | 2d |
| Análisis, Organizar | Eliminar gráfico propio | Rojo | 2e |
| Análisis, editar gráfico | Restablecer el original (ahora vs. original) | Ámbar | 2f |
| Step up AI | Crear plan: meta, plazo, aporte mensual, recorte | Azul | 2g |
| Ajustes | Cambiar moneda | Azul | 2h |
| Ajustes | Cambiar días de pago (recalcula quincenas desde hoy) | Ámbar | 2i |
| Ajustes | Cerrar sesión | Azul | 2j |
| Ajustes | Borrar todos los datos | Rojo | 2k |
| Presupuestos | Eliminar presupuesto o meta (avisa que se pierde el avance) | Rojo | por definir |
| Categorías | Archivar categoría (no se puede desarchivar en la app) | Rojo | auditoría 2026-10-26 |
| Ajustes · Atajos | Generar una clave nueva (los atajos con la vieja dejan de funcionar) | Ámbar | auditoría 2026-10-26 |
| Compartidas | Rechazar una invitación (para entrar hace falta otra) | Rojo | auditoría 2026-10-26 |
| Repetidos | Eliminar repetido | Rojo | auditoría 2026-10-26 |
| Step up AI | Eliminar plan de ahorro | Rojo | auditoría 2026-10-26 |
| Ajustes · Datos | Importar respaldo (reemplaza todo; filas con lo que trae) | Rojo | auditoría 2026-10-26 |

Sin diálogo, a propósito (reversibles): mover entre bolsillos, "Simplificar deudas" y "Todo en una moneda" en compartidas, monedas rápidas, apagar Step up AI (no borra el chat), marcar pagado el ciclo de una tarjeta (aviso con "Deshacer").

## 3. Implementación sugerida

- Un componente `ConfirmSheet` con props `variant: 'sheet' | 'center'`, `tone: 'neg' | 'q10' | 'q25'`, `title`, `body`, `rows?`, `confirmLabel`, `onConfirm`, `onCancel`, y `extraActions?` para el caso de descartar.
- Hook `useConfirm()` que devuelve `confirm(opts): Promise<boolean>` para usarlo como `if (await confirm({...})) deleteTx(id)`.
- Textos en ES y EN (`src/i18n/texts.ts`). Los valores de las filas vienen de datos ya existentes; ninguna acción nueva en el dominio.
- Accesibilidad: `role="alertdialog"`, `aria-labelledby`, atrapar foco, Esc cierra, botones de al menos 44 px.

## 4. Prompt para Claude Code

```
Lee docs/DIALOGOS.md, docs/REFACTOR-INDIGO.md y el prototipo docs/prototipo/Step Up Dialog.dc.html (turnos 1 y 2).

Implementa el componente ConfirmSheet y el hook useConfirm() siguiendo la sección 1 y 3 de DIALOGOS.md, solo con tokens existentes (sin hex sueltos), en ES y EN.

Después conecta cada confirmación de la tabla de la sección 2 en su pantalla, sin cambiar la lógica de dominio (src/domain/**). Los valores de la tarjeta de resumen se calculan con datos que ya existen; si falta alguno, déjalo marcado como [DATO NUEVO] y no lo inventes.

Reglas: usar "saldo disponible" y no "Te queda" en los textos; no confirmar acciones reversibles; Cancelar a la izquierda y la acción a la derecha; en "Descartar" mostrar el segundo paso solo al elegir "Descartar siempre".

Al terminar corre: npm run typecheck && npm run lint && npm test && npm run test:e2e, y actualiza los e2e que eliminaban o descartaban sin confirmar.
```
