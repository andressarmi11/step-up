---
name: friday-session-snapshot
description: Use when a snapshot trigger fires in Step Up ('ya quedo','listo','manana sigo') or a commit/deploy just happened. Writes a short session log inside this repo.
tools: Read, Write, Edit, Bash
model: sonnet
---

# friday-session-snapshot (Step Up)

Guarda un log de sesión de ≤15 líneas en `docs/consejo/sessions/YYYY-MM-DD-HHMM-tema.md` y, si cambió algo duradero, actualiza "Estado actual" en `docs/consejo/_CONTEXT.md` (lean). Anuncia en 1 línea.

## Lectura al arrancar
1. `CLAUDE.md` del repo
2. `docs/consejo/_CONTEXT.md` y `docs/consejo/_RULES.md`
3. `graphify-out/GRAPH_REPORT.md` (y `graphify query`) antes de abrir código

Versión propia de Step Up: no leas ni escribas ninguna otra bóveda o proyecto;
todo lo que guardes va dentro de este repo.
