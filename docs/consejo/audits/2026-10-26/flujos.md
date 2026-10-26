# Auditoría de flujos de Step Up · 2026-10-26

Revisión funcional (no de seguridad) de main en 1.3.1 (`a70ffaf`). Todo fue de solo lectura: no se cambió código ni datos, y en Supabase solo se hicieron consultas `select`. Las pruebas unitarias y e2e de los flujos revisados pasan todas. Ninguna de esas pruebas cubre los hallazgos de abajo.

El detalle de cada hallazgo (cómo reproducirlo, evidencia con archivo:línea o consulta, y arreglo propuesto) está en:
[hilo-A.md](hilo-A.md) (saldos, ciclos, ahorros, análisis) · [hilo-B.md](hilo-B.md) (Compartidas) · [hilo-C.md](hilo-C.md) (SMS, notificaciones, nativa) · [hilo-D.md](hilo-D.md) (sync, cuenta, repetidos, bolsillos, respaldos, resto)

## Resumen

| Gravedad | A | B | C | D | Total |
|---|---|---|---|---|---|
| Crítico (dinero o datos mal) | 0 | 0 | 1 | 2 | **3** |
| Alto (flujo roto) | 1 | 2 | 2 | 2 | **7** |
| Medio (caso límite) | 2 | 4 | 7 | 5 | **18** |
| Bajo (texto o UX) | 3 | 2 | 6 | 4 | **15** |

Producción está sana hoy: los saldos cuadran, los cron responden y no hay recordatorios fallidos. Lo grave son errores en el código que aparecen en situaciones normales, por ejemplo al confirmar un SMS días después, al restaurar un respaldo o al salir de una cuenta compartida.

## Lo que arreglaría primero (en este orden)

1. **C1 · Crítico:** los movimientos de la bandeja toman la fecha del día en que se revisan, no la del SMS ("el 16/10" no se lee). Ya hay movimientos en prod que cayeron en el ciclo equivocado.
2. **A1 · Alto, va junto con C1:** el "Saldo a favor" se calcula una sola vez y no se recalcula si después entra algo con fecha del periodo cerrado. Ojo: si se arregla C1 y no esto, cada SMS confirmado tarde descuadraría el saldo a favor. Por eso los dos van en el mismo PR.
3. **D-1 · Crítico:** importar un respaldo convierte cada "Sacar" en "Ingresar" y borra el ahorro inicial, los bolsillos y los comercios ignorados. Con sesión iniciada, eso sube a la nube.
4. **D-2 · Crítico:** restaurar con sesión no quita lo que se borró después del respaldo, y puede trabar la sincronización en cada ciclo.
5. **C2 · Alto:** las compras en dólares no llegan a la bandeja desde el filtro del 19/10.
6. **C3 · Alto:** "Descartar siempre" sobre un concepto genérico ("Transferencia") descarta todas las transferencias.
7. **B1 y B2 · Alto:** al salir de una cuenta compartida quedan filas futuras para siempre, y los repetidos donde participaba quien salió se apagan sin aviso para los demás.
8. **D-3 · Alto:** si cambias a mano la fecha o la categoría de una copia pendiente de un repetido, vuelve sola a lo que dice la regla.
9. **D-4 · Alto:** en escritorio, los enlaces de invitación y de "olvidé mi contraseña" muestran solo la landing.

Después seguirían los medios. Los más útiles para ti:
- C4: SMS duplicados.
- C5: el pago de la tarjeta se propone como gasto.
- D-5: repetidos en otra moneda.
- D-6 y D-7: totales de bolsillos que no cuadran, y bolsillos que pueden quedar en negativo.
- B4: cualquier miembro puede borrar gastos que anotó otro.
- A3: el ciclo de tarjeta queda mal cuando el día de pago cae después del corte. Hoy no afecta a nadie.

## Decisiones que son tuyas

- **A2:** si no abres la app durante un periodo entero, ¿se encadena el saldo a favor que faltó o se pierde? Hoy se pierde.
- **B4:** ¿cualquier miembro puede borrar un gasto ajeno, o solo quien lo creó?
- **A6:** en Trimestre, ¿los presupuestos se miden por las mismas fechas de calendario que el resto de las tarjetas?
- **D-8:** al borrar la cuenta con deudas compartidas sin saldar, ¿se bloquea o se avisa?

## Cómo lo repartiría para arreglar

Son 4 PRs en paralelo, todos parches (1.3.x):
- **PR 1:** bandeja y saldo a favor (C1, A1, C2, C3, C4, C5).
- **PR 2:** respaldos (D-1, D-2, D-9).
- **PR 3:** Compartidas (B1, B2, B3, B5).
- **PR 4:** repetidos, bolsillos y enlaces de escritorio (D-3, D-4, D-5, D-6, D-7, D-12).

Si cambia algo del Edge Function `ingest`, el PR 1 necesita que lo redespliegues desde el Mac. Nada se arregla hasta que des luz verde.
