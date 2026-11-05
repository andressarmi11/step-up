---
project: step-up
type: rules
tags: [project, step-up, rules]
---

# Step Up — Reglas

Las reglas completas están en `CLAUDE.md` del repo; esto es el resumen para el
consejo y los agentes.

- Una rama y un PR a `main` por cambio; se fusiona con el CI en verde.
- Cada PR que cambia la app sube la versión (semver) y añade su entrada al
  `CHANGELOG.md`.
- Commits y títulos de PR en español, descriptivos, con la versión al final:
  `Arreglar el check de Cloudflare en los PR (1.13.2)`.
- `npm run typecheck && npm run lint && npm test && npm run test:e2e` en verde.
- Textos nuevos en `src/i18n/texts.es.ts` y `src/i18n/texts.en.ts` (el inglés carga aparte; `texts.ts` une los dos).
- Nunca borrar tests; actualizar los e2e cuando cambia el comportamiento.
- `graphify update .` en cada PR.
- Todo lo del consejo (auditorías, discovery, sesiones) se escribe dentro de
  este repo, en `docs/consejo/`. Nunca en otra bóveda ni en otro proyecto.
