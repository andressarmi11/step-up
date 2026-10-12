# Step up — Asistente de ahorro con IA ("Step up AI") · móvil y escritorio

> **Para la sesión que implementa esto:** extiende "Ayúdame a ahorrar" (`docs/presupuestos/PRESUPUESTOS-Y-AHORRO.md`, parte B). El motor de recortes (`domain/savings/plan.ts`) sigue siendo la fuente de todas las cifras: la IA **explica y conversa, nunca calcula por su cuenta**. ES y EN. Este documento reemplaza al anterior `AHORRO-AI.md` e incluye móvil y escritorio.
>
> Prototipo: `docs/prototipo/Step Up Rediseno.dc (4).html`.
> - **Móvil (1a):** Análisis → Ayúdame a ahorrar → "Pregúntale a Step up AI". En "Dónde recortar", toca una categoría.
> - **Escritorio (3a):** Análisis → "Preguntar a la AI" o, dentro del plan, el botón "✦ Step up AI".

## 1. Comportamiento común

- **Al abrir solo saluda**, sin volcar datos: "Hola Andres, soy Step up AI. Pregúntame lo que quieras sobre tus finanzas: en qué gastas, cuánto te queda, dónde puedes ahorrar o cómo armar una meta." Debajo, chips de preguntas sugeridas.
- A partir de ahí responde lo que pregunte el usuario con **sus datos reales**: cuánto le queda, qué es lo más grande del mes, qué está pendiente, cómo van sus presupuestos, por qué subió una categoría, qué suscripciones revisar y cómo armar una meta.
- Mismo historial de chat en móvil y escritorio.
- Burbujas: usuario a la derecha (`--q10`, texto `--paper`); asistente a la izquierda (`--surface`). Indicador de escritura con 3 puntos.
- Chips sugeridos: "¿Dónde puedo ahorrar más?", "Quiero ahorrar 3M en 6 meses", "Mi meta: 10M en 1 año", "¿Por qué subió Salud?", "¿Y las suscripciones?", "Dame un plan". Enter envía.

### Tarjetas de plan dentro del chat

Si el mensaje habla de plan, meta, ahorro o intensidad, la respuesta trae **3 tarjetas** (Suave, Equilibrado, Intenso):
- Ahorro adicional por mes, calculado por el motor con esa intensidad, y las 3 categorías con más recorte.
- Veredicto realista:
  - Con meta y plazo: "Alcanza: necesitas $X/mes y este plan da $Y" (verde) o "No alcanza en N meses. Realista: M meses" (ámbar).
  - Con meta sin plazo: "Meta X en N meses".
  - Sin meta: una frase por nivel.
- Etiqueta **Recomendado** en la intensidad más suave que sí alcance (Equilibrado si no hay meta).
- **"Usar este plan"** precarga intensidad, meta (monto y plazo) y lleva a la pantalla del plan, donde el usuario revisa y toca "Crear presupuesto". **El chat nunca crea nada solo.**
- Se interpreta del texto: monto ("3 millones", "3M", "500 mil", "$2.000.000"), plazo ("6 meses", "1 año") e intención.

## 2. Consejos por categoría en "Dónde recortar"

Cada fila del plan se **despliega** (móvil: toque en la fila; escritorio: siempre visible) y muestra, con datos reales:
1. **Dato clave** en ámbar (`--q25`, 12 px/700): p. ej. "14 domicilios este mes · 312 mil", "38 % sobre tu promedio · PlayStation y DGO lo más alto", "11 viajes en Uber este mes", "3 activas · 117 mil · DGO es la más cara (94 mil)".
2. **Por qué** se recorta (el texto que ya existía).
3. **"Qué puedes hacer"**: 3 consejos con viñeta verde. Ejemplos:
   - Alimentación: máximo 2 noches de domicilio por semana, mercado grande una vez por quincena con lista, almuerzos listos el domingo.
   - Entretenimiento: pausar DGO los meses sin uso, tope de salidas por quincena, aprovechar el catálogo ya pagado.
   - Compras: regla de 48 horas, lista de deseos y compra mensual, comparar precios.
   - Transporte: cambiar 3 viajes por bus o bici, compartir viaje en rutas repetidas, evitar horas pico.
   - Suscripciones: cancelar la que no se usó en 30 días, pasar a plan anual, planes familiares.
   - Salud: genéricos (30–60 % menos), agrupar citas y exámenes, autorización de la EPS antes de pagar particular.
   - Hogar es fijo y no se recorta.
4. **Botón "✦ Preguntar a la AI sobre {categoría}"**: abre el chat y envía una pregunta ya redactada por categoría (p. ej. "¿Cómo recorto alimentación sin comer peor?").
- Los consejos y datos vienen de `PLAN_INFO[categoría]` (ES/EN): en producción se generan por plantillas desde los datos del usuario y **si no hay un dato que lo respalde, esa categoría no se sugiere**. Los consejos genéricos son estáticos y revisados.
- Móvil: la fila pasa de `<button>` a `<div role="button">` porque contiene un botón. El botón del chat llama a `stopPropagation`.

## 3. Móvil

- **Entrada**: tarjeta con ✦ bajo el subtítulo de la pantalla del plan ("Pregúntale a Step up AI · Dudas, metas y planes con tus datos").
- Se abre como **paso "Asistente"** dentro del mismo overlay del plan (`‹ Plan` vuelve). Encabezado con ícono, "Step up AI" y "Conoce tus movimientos, presupuestos y metas".
- Pie fijo: chips con scroll horizontal + input redondeado de 48 px + botón de enviar.
- Desde "Dónde recortar" → "Preguntar a la AI" entra a este paso y envía la pregunta.

## 4. Escritorio (≥ 1100 px)

- **Panel lateral derecho de 460 px** sobre la página del plan (no es una pantalla aparte): fondo `--paper`, borde izquierdo y sombra suave, **sticky** (alto 900 px) para que el campo de escritura quede siempre a la vista. El resto de la página sigue visible y operable.
- **Entradas**:
  - En la tarjeta "Ayúdame a ahorrar" de Análisis: botón secundario "✦ Preguntar a la AI" junto a "Ver mi plan". Abre el plan y el panel.
  - En el encabezado del plan: botón "✦ Step up AI" (alterna con "Cerrar AI").
  - En cada categoría de "Dónde recortar": "✦ Preguntar a la AI sobre …".
- **Contenido del panel**: encabezado (ícono, nombre, subtítulo, ✕), mensajes con scroll, y abajo los chips en varias líneas (no scroll horizontal) y el input de 46 px.
- **"Usar este plan"** (desde las tarjetas) carga la configuración en el panel **Personalizar** de la derecha de la página y deja el chat abierto, para ver cómo cambian el ahorro y las categorías al instante. No abre ninguna pantalla.
- Esc cierra el panel. Con menos de 1100 px el panel no aplica: se usa el paso "Asistente" del móvil.
- Tabla "Dónde recortar" en 4 columnas `36px | 160px | 1fr | stepper` (la fila conserva el stepper del recorte, así que el nombre baja a 160 px para dar espacio a los consejos), con la columna central con dato clave, por qué, consejos y botón de la IA; filas alineadas arriba.

## 5. Cómo responde (sin modelo de IA, en el dispositivo)

Decisión de Root (2026-10-12): cero costos y privacidad total. Step up AI **no usa ningún modelo de IA** ni servicio externo, y **no hay Edge Function**: todo corre en el teléfono o el navegador, con los datos locales (Dexie) y el motor `buildPlan`. Nada sale del dispositivo, funciona sin internet y no hace falta límite de mensajes.

- **Contexto** (`src/domain/savings/chat/context.ts`, armado en el dispositivo): ingresos recibidos, gastos pagados, pendientes y lo que queda del mes de pago (los mismos números de Inicio); gastos del mes de mayor a menor; presupuestos del mes con su avance; domicilios y viajes del mes; y el plan del motor en Suave, Equilibrado e Intenso con los "No tocar" de la pantalla.
- **Intención** (`chat/intents.ts`): palabras clave ES/EN. Cuánto me queda, lo más grande, pendientes, presupuestos, por qué subió X, una categoría, suscripciones, domicilios, transporte, dónde ahorrar, meta o plan, saludo, gracias, resumen.
- **Solo finanzas personales**: un mensaje sin nada de dinero, categoría ni monto recibe "Solo puedo ayudarte con tus finanzas en Step up…". Inversiones, cripto o acciones: "Solo te ayudo con tus gastos y tu ahorro…".
- **Respuestas** (`src/features/savings/assistant/answers.ts`): plantillas ES/EN de máximo ~80 palabras, con cifras del contexto y del motor; nunca recortan fijos ni bajan de un piso, respetan "No tocar", dicen si una meta es realista y proponen una alcanzable. Sin markdown. Nunca quedan vacías ni muestran errores técnicos.
- **Parseo** (`chat/parse.ts`): monto ("3M", "2,5M", "3 millones", "3 palos", "500 mil", "500k", "$2.000.000", "3 million") y plazo ("6 meses", "1 año", "medio año", "8 semanas", "para diciembre").
- **Historial**: últimos 50 mensajes en la tabla local `assistant` (Dexie v7), igual en la vista móvil y la de escritorio del mismo dispositivo; no se sincroniza. "Borrar conversación" lo vacía.
- **Privacidad**: Ajustes → Tus datos explica que responde con reglas en el dispositivo y tiene el interruptor "Usar Step up AI" (apagado oculta todas las entradas).
- Un modelo gratuito solo entraría si garantiza cero costo y cero retención o entrenamiento con los datos; en 2026-10 ninguno lo cumplía (las capas gratis en la nube sacan los datos del dispositivo; los modelos en el navegador pesan 1–2 GB y no corren en iPhone). Si algún día entra, solo podrá reescribir la frase, nunca las cifras.

### Seguimiento de un plan (v1.20)

- El chat recuerda el último plan (meta, plazo, categorías excluidas) de los últimos 6 mensajes. "¿Y en 3 meses?", "no en 20 meses sino este mes", "mejor 500 mil" o "sin tocar comida" lo ajustan en vez de caer en "fuera de tema". Una pregunta ("¿cuánto me queda este mes?") sigue siendo esa pregunta.
- Tres formas de pedir: un total con plazo ("3M en 6 meses"), un monto al mes ("500 mil al mes", opcional "por 6 meses") o solo un plazo ("¿cuánto puedo ahorrar en 6 meses?"). "Usar este plan" las precarga como meta o como monto al mes con su duración.
- Plazos: "este mes", "esta quincena", "el próximo mes", "este año"; si hay dos, vale el último.
- Meta para este mes: sale de "Te queda" del mes, no de los recortes. Si no alcanza, dice cuánto queda y el plazo con el plan Equilibrado.
- Las tarjetas suman recortes + lo que se puede apartar de lo que sobra, y lo muestran ("Apartar X al cobrar").
- "Dónde ahorrar", los planes y el resumen empiezan por lo que va alto este mes.
- Fase 2 (después): Cloudflare Workers AI con tope diario por usuario, solo para redactar; las cifras siguen saliendo del motor y no se envían movimientos.

## 6. Tests

- Unitarios (`chat/chat.test.ts`, `assistant/answers.test.ts`): parseo de monto y plazo; intenciones y rechazo de temas ajenos e inversiones; veredicto "alcanza / no alcanza" y recomendado; ninguna tarjeta incluye fijos ni "No tocar"; "cuánto me queda" con los totales correctos; respuestas de máximo ~80 palabras.
- e2e `45-savings-chat` (móvil): abrir el chat → solo hay saludo → chip "Quiero ahorrar 3M en 6 meses" → 3 tarjetas → "Usar este plan" → plan con la meta → Crear; temas ajenos e inversiones rechazados; sin red responde igual; fila de "Dónde recortar" con dato, consejos y pregunta a la AI.
- e2e `46-savings-chat-desktop` (1440 px): "Preguntar a la AI" → panel de 460 px → pregunta de categoría → "Usar este plan" actualiza Personalizar sin cerrar el panel; Esc y "Cerrar AI" lo cierran; el interruptor de Ajustes lo oculta.

## 7. Checklist

- [ ] Saludo inicial sin datos; resto por pregunta
- [ ] `PLAN_INFO` por categoría (dato, consejos, pregunta) en ES/EN
- [ ] Filas de "Dónde recortar" desplegables con consejos y botón de IA (móvil y escritorio)
- [ ] Paso Asistente en el overlay del plan (móvil)
- [ ] Panel lateral sticky de 460 px (escritorio) y sus 3 entradas
- [ ] Contexto armado en el dispositivo, sin modelo ni Edge Function
- [ ] Parseo de meta/plazo, tarjetas de 3 intensidades y "Usar este plan" sin crear nada
- [ ] Respuestas por reglas y rechazo de temas ajenos
- [ ] ES/EN, typecheck, lint, test y e2e en verde
