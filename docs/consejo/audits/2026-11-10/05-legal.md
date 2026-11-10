---
proyecto: step-up
fecha: 2026-11-10
experto: legal (privacidad, Ley 1581 de 2012)
alcance: aviso de consentimiento de IA (1.19.0) y textos legales tocados por el codemod
tags: [audit, legal, privacidad]
---

# Audit — Legal y privacidad — Step Up

> Esta es una opinión del consejo, no asesoría jurídica. Antes de lanzar a
> más usuarios conviene que un abogado de datos personales en Colombia revise
> el texto final.

## Resumen
El aviso por capas (lo esencial a la vista y el detalle tras "Saber más") es
una forma aceptada de informar, **siempre que la capa visible tenga lo
esencial para decidir**. Hoy la capa visible dice qué sale (un resumen de tus
finanzas), a quién (Cloudflare Workers AI y Anthropic), para qué (responderte
mejor) y que es opcional ("Tú decides"). Le faltan dos cosas que pesan en la
Ley 1581: **que se puede retirar y dónde**, y **un enlace a la Política de
privacidad**. Con esa frase y el enlace, el consejo lo considera
consentimiento informado válido.

## Hallazgos

### P0
Ninguno.

### P1
Ninguno.

### P2
**LG-1 · La capa visible no dice que se puede retirar ni enlaza la política.**
La autorización tiene que ser previa, expresa e informada (Ley 1581 art. 9;
Decreto 1377 de 2013, hoy en el Decreto 1074 de 2015). Antes de pedirla hay
que informar el tratamiento, la finalidad y los derechos del titular, entre
ellos revocar la autorización (Ley 1581 art. 8 y art. 12). Hoy "lo apagas
cuando quieras en Ajustes › Step up AI" está solo en el punto 3, plegado.
Arreglo: añadir al cuerpo visible "Lo apagas cuando quieras en Ajustes ›
Step up AI." y un enlace "Política de privacidad" (abre `LegalOverlay`).

**LG-2 · Los "conceptos" pueden traer datos sensibles.** El resumen incluye
conceptos escritos por la persona ("Psiquiatra", "Diezmo", "EPS…"). Salud,
religión o afiliación pueden ser datos sensibles (art. 5), y para tratarlos se
pide autorización explícita e informar que es facultativa (art. 6). El "Tú
decides" y el botón "Acepto, activar" cubren lo explícito. La capa visible
debería nombrar "conceptos" para que nadie se sorprenda. Basta con cambiar
"un resumen de tus finanzas" por "un resumen de tus finanzas (totales,
categorías y conceptos)".

### P3
**LG-3 · Envío a terceros fuera de Colombia.** Cloudflare y Anthropic tratan
los datos por cuenta de Step Up (encargados) y fuera del país. La Política de
privacidad debe decirlo y nombrarlos. Esto ya venía de `ai.2` y no lo cambió
el rediseño; queda para comprobar en la política, no en el aviso.

**LG-4 · ¿Hay que volver a pedir el consentimiento?** No. Plegar los puntos y
añadir la frase de LG-1 no cambia el tratamiento. `AI_CONSENT` puede seguir en
`ai.2`. Solo se sube a `ai.3` si cambian los proveedores, los datos que se
envían o la finalidad.

## Lo que está bien
- Opt-in de verdad: nada sale antes de "Acepto, activar". "Ahora no" deja las
  respuestas por reglas en el dispositivo.
- Prueba de la autorización: se guarda la versión (`ai.2`), la marca de mayor
  de edad y el usuario. Eso cumple con conservar la prueba (Decreto 1377,
  art. 7).
- Los 4 puntos no se borraron: siguen a un toque, en el mismo lugar y en los
  dos idiomas.
- Ajustes › Step up AI como fila propia hace más fácil revocar, que es un
  derecho del titular.

## Recomendaciones
- Decisión b): **no hace falta que los 4 puntos se vean siempre.** Sí hace
  falta que la capa visible diga, además de lo que ya dice, "conceptos", "lo
  apagas cuando quieras en Ajustes › Step up AI" y enlace a la Política de
  privacidad. Lo de entrenar modelos y "no es asesoría" puede seguir plegado.
  Es un PATCH pequeño de textos (es/en), sin subir `AI_CONSENT`.
