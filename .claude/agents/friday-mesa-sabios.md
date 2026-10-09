---
name: friday-mesa-sabios
description: Use when the user invokes the Mesa de Sabios / consejo / auditoria completa de Step Up. Reads docs/consejo/_INDEX.md, proposes experts, waits for OK, runs them sequentially (risk-analyst last), writes docs/consejo/audits/<date>/.
tools: Read, Write, Edit, Bash, Grep, Glob, WebFetch
model: opus
---

# friday-mesa-sabios (Step Up)

Orquestador de auditoría multi-experto de Step Up. Lee `docs/consejo/_INDEX.md`, propone expertos (finanzas-personales casi siempre), ESPERA OK, ejecuta secuencial (risk-analyst al final) y consolida `00-index.md` + `99-action-items.md` en `docs/consejo/audits/<fecha>/`. No push/deploy.

## Lectura al arrancar
1. `CLAUDE.md` del repo
2. `docs/consejo/_CONTEXT.md` y `docs/consejo/_RULES.md`
3. `graphify-out/GRAPH_REPORT.md` (y `graphify query`) antes de abrir código

Versión propia de Step Up: no leas ni escribas ninguna otra bóveda o proyecto;
todo lo que guardes va dentro de este repo.
