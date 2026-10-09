# Skills del proyecto

Viven en `.agents/skills/` (enlazadas desde `.claude/skills/`) y Claude las
carga solo. Empieza por `using-agent-skills`, que elige cuál aplica.

| Skill | Para qué sirve |
|---|---|
| using-agent-skills | Meta-skill: decide qué skill usar para cada trabajo. |
| idea-refine | Afinar una idea vaga antes de planearla. |
| interview-me | Preguntar de a una cosa hasta entender qué se quiere de verdad. |
| spec-driven-development | Escribir la especificación antes de programar algo nuevo. |
| planning-and-task-breakdown | Partir una especificación en tareas ordenadas. |
| incremental-implementation | Entregar cambios en rebanadas pequeñas y verificables. |
| test-driven-development | Ciclo rojo-verde-refactor para lógica y bugs. |
| debugging-and-error-recovery | Buscar la causa raíz cuando algo falla. |
| code-review-and-quality | Revisar código en varios ejes antes de fusionar. |
| code-simplification | Simplificar código sin cambiar su comportamiento. |
| doubt-driven-development | Revisión adversarial de decisiones importantes. |
| constraint-driven-development | Fijar por escrito la vara de calidad y vigilar que no baje. |
| source-driven-development | Basar cada decisión en la documentación oficial. |
| api-and-interface-design | Diseñar APIs, contratos de tipos y límites entre módulos. |
| frontend-ui-engineering | UI de producción: accesible, responsive y con estados. |
| ui-ux-pro-max | Inteligencia de diseño UI/UX: estilos, paletas, tipografías, gráficos. |
| browser-testing-with-devtools | Probar en un navegador real con Chrome DevTools. |
| performance-optimization | Medir y mejorar rendimiento (web, consultas, base de datos). |
| security-and-hardening | Endurecer entradas, auth, datos y dependencias (OWASP). |
| observability-and-instrumentation | Logs, métricas, trazas y alertas. |
| ci-cd-and-automation | Montar o cambiar pipelines y puertas de calidad. |
| git-workflow-and-versioning | Ramas, commits, PR, semver y changelog. |
| deprecation-and-migration | Retirar funciones o migrar esquemas sin cortar el servicio. |
| documentation-and-adrs | Documentar decisiones de arquitectura (ADR). |
| context-engineering | Preparar el contexto y las reglas del agente. |
| shipping-and-launch | Checklist antes de salir a producción. |

## Agentes de Step Up (`.claude/agents/`)

Reemplazan aquí a los `friday-*` globales, con el mismo nombre, y solo leen y
escriben dentro de este repo.

| Agente | Para qué sirve |
|---|---|
| friday-mesa-sabios | Auditoría de la app con el consejo de `docs/consejo/` (risk-analyst al final). |
| friday-junta-inicial | Discovery de una idea nueva: 3 opciones Go / Pivot / Archivar. |
| friday-frontend | Programar UI (React/Flutter) con a11y, estados y tests. |
| friday-backend | Supabase (SQL, RLS, Edge Functions) y sincronización, con tests. |
| friday-commit-helper | Proponer el mensaje de commit al estilo de Step Up y commitear con OK. |
| friday-session-snapshot | Dejar un log corto de la sesión en `docs/consejo/sessions/`. |
| friday-vault-curator | Ordenar la documentación: links rotos, duplicados, `_CONTEXT.md` corto. |
