# Guía de Contribución para Agentes de IA (AGENTS.md)

Este documento resume las normas operativas, el flujo de entrega y los comandos de verificación del repositorio **gripm** (`@gripm/board`).

---

## 0. Ecosistema Gripm y Dogfooding (DEV-250)

- **Gripm Board (`@gripm/board`, este repositorio):** Cockpit visual web, CLI local-first, motor Markdown/JSON y servidor MCP. El paquete npm distribuye la app, el CLI, `gripm-mcp` y la skill `.agents/skills/gripm/`.
- **Gripm Playbook (`@gripm/playbook`, repositorio `gripm-playbook`):** Framework metodológico independiente para agentes. En este repo se usa por dogfooding bajo `.agents/skills/` (gobernado por `.gripm/playbook-lock.json`) y queda excluido del tarball npm.

---

## 1. Flujo de Entrega (`draft` -> `doing` -> `review` -> `ready` -> `done`)

- Toda modificación de código en este repo se vincula a una tarea en `backlog/tasks/`.
- **Línea de llegada de desarrollo (`ready`):** Dev implementa y mueve la tarea a `review`; QA certifica en `ready`. Solo `release-management` mueve ítems de `ready` a `done` tras verificar el despliegue real en producción.
- **Invariante de producción:** Ningún ítem existe en producción sin estar en `done`, y ningún ítem pasa a `done` sin despliegue real.
- **Promoción web de producción (DEV-340):** Ejecutar `npm run deploy:prod` únicamente desde `main` limpio (`scripts/deploy-prod.js` bloquea despliegues desde `dev` o con árbol sucio).
- **Sprints y Releases desacoplados:** Los releases se arman por valor entregado con ítems `ready`, con o sin sprint activo. El cierre de sprint y la retrospectiva solo se ejecutan por indicación explícita del PO.
- **Sincronización del backlog:** Al crear o modificar tareas en `backlog/tasks/`, ejecutar `npm run backlog:sync` para mantener `BACKLOG.md` sincronizado.

---

## 2. Git y Concurrencia Multi-Agente

- **1 tarea = 1 commit consolidado** (código + `.md` de la tarea), ejecutado únicamente con autorización explícita del usuario.
- Los hooks pre-commit (`verify-backlog-sync.js` y `verify-changes.js`) validan sincronización del backlog e integridad estructural antes del commit.
- **Concurrencia:** Antes de editar o usar Git, revisar `git status --porcelain` y tareas en `doing` con `claimed_by` ajeno. No ejecutar `git checkout` ni `git restore` sobre trabajo ajeno; aislarse en un `git worktree` cuando haya otro agente activo.

---

## 3. Pirámide de Verificación

Antes de pasar a `review`/`ready` o cortar un release, ejecutar en orden:

1. `npx tsc --noEmit` - 0 errores de tipado estricto.
2. `npm test` - Suite unificada de pruebas headless (código 0).
3. `npm run test:linux` - Cuando el cambio toca runtime, CI, I/O o sistema de archivos (DEV-190).
4. `npm run backlog:sync && npm run backlog:check` - Coherencia de tareas y `BACKLOG.md`.
5. `npm run audit:repo -- --strict` - Salud del repo y presupuesto LOC (< 500 LOC saludable, < 1000 LOC techo).
6. `npm run publish:check` - Superficie de publicación limpia.
7. `npm run build` - Bundle Vite, MCP App y binarios en `bin/`.
8. `node scripts/verify-changes.js --all` - Validación estructural y de codificación en todo el árbol.

Cada criterio de aceptación tildado (`- [x]`) debe estar respaldado por una verificación ejecutable. Evitar automatización de navegador (`browser_subagent`) para lógica, estado o contratos verificables de forma headless.

---

## 4. CLI Agent-First y Servidor MCP Slim

- **CLI `--json` (preferido en terminal):** `gripm next --json`, `gripm task <ID> --json`, `gripm task update <ID> ... --json`, `gripm evidence [<ID>|--base <ref>|--diff] --json`, `gripm check <ID> --json`.
- **MCP (`npm run mcp` / `bin/gripm-mcp.js`):** Modo slim por defecto con 6 herramientas (`gripm_open_board`, `gripm_task`, `gripm_review`, `gripm_context`, `gripm_release`, `gripm_retro`). Pasar `--tools full` o `GRIPM_MCP_TOOLS=full` para el catálogo clásico de 27 herramientas; todas las herramientas clásicas siguen activas en `tools/call`.

---

## 5. Reglas y Referencias Desacopladas

- **Dominio y modelo de datos:** [`.agents/rules/gripm-domain.md`](.agents/rules/gripm-domain.md)
- **Seguridad (SEC-01 a SEC-10):** [`.agents/rules/security.md`](.agents/rules/security.md) y [`SECURITY.md`](SECURITY.md)
- **Flujo Git y worktrees:** [`.agents/rules/git-workflow.md`](.agents/rules/git-workflow.md)
- **Dogfooding del backlog:** [`.agents/rules/backlog-dogfooding.md`](.agents/rules/backlog-dogfooding.md)
- **Protocolo de release:** [`.agents/skills/release-management/SKILL.md`](.agents/skills/release-management/SKILL.md)
- **Auditoría UX:** [`.agents/skills/code-level-ux-auditor/SKILL.md`](.agents/skills/code-level-ux-auditor/SKILL.md)
