---
name: pack-reference
description: >
  Use when you need to look up opencode pack structure, naming conventions, project doc paths,
  session memory layout, plugin/npm setup, or non-critical pack-level rules. The 9 mandatory
  behaviors + security baseline + prompt defense live in AGENTS.md (always loaded at boot);
  this skill covers the reference material that's only consulted on-demand — for example:
  "where do PRDs go", "what's the naming convention", "which plugins are auto-loaded",
  "how do memory layers work", "when should I trigger a snapshot", "what shouldn't I do in the pack".
---

# pack-reference

Quick reference for opencode pack structure, conventions, and standards. Loaded on-demand by the primary agent when it needs to look up paths, naming rules, plugin behavior, or session memory layout.

**Scope**: reference material only. The 9 mandatory behaviors + security baseline + prompt defense are in `AGENTS.md` (always loaded at boot) and NOT duplicated here.

## Que es esto

Starter pack portable de opencode. El "producto" son los agentes, los slash commands y los skills (conteo exacto: `node .opencode/bin/counts.js --json`). No es codigo de aplicacion — es config + prompts + CLIs en `.opencode/bin/`.

## Estructura

```
.
├── opencode.json          Config principal
├── .opencode/             PACK template (portable)
│   ├── agents/            subagentes (description + mode + permission)
│   ├── commands/          slash commands
│   ├── plugins/           Local plugins (hookify.ts = 2 hooks + redactor/)
│   ├── bin/               CLIs nativos
│   ├── examples/          3 downstream demos (node-api, python-data, react-app)
│   ├── manual/            PACK docs (info del pack, NO del proyecto)
│   ├── package.json       Plugin deps (npm install on first clone)
│   ├── AGENTS.md          (cargado al boot, contiene core rules)
│   ├── CONVENTIONS.md     Naming + path conventions
│   ├── agent -> agents    JUNCTION oculta (backwards compat opencode 1.17.x)
│   └── skill -> ../.agents/skills  JUNCTION
├── .agents/skills/        ALL skills (pack + user-installed)
└── docs/                  PROJECT docs (single location, easy to take anywhere)
    ├── PROJECT.md         (auto-gen por refresh-project.js)
    ├── AGENTS_INDEX.md    (auto-gen por build-agents-index.js)
    └── prds/  plans/  reports/  audits/  sessions/  state/  instincts/
```

## Router de despacho (2 artefactos)

- `.agents/skills/router/SKILL.md` — tabla de despacho compacta (triggers -> destino). Es lo unico que se carga en cada despacho; presupuesto congelado en `evals/cases/router-rows.json` y vigilado por E12 (<=10,000 B, 164 filas, 61/62 skills con fila). Hoy 9,655 B (~2,414 tok).
- `.agents/skills/router-detail/SKILL.md` — protocolo completo on-demand (when-NOT, free-tier override, notas de stack, anti-patrones); <=6,000 B vigilado por E13. Se carga solo cuando la tabla empata.
- `/route` (comando) — ejemplos de decision y pareos agente+skill; on-demand, nunca entra en el despacho.

`measure-tokens` separa `info.router` (solo el archivo de despacho) de `info.router.onDemand` (`/route` + `manual/ROUTE.md`).

## Convenciones obligatorias

1. **Nombres de carpetas en PLURAL** (`.opencode/agents/`, `.opencode/commands/`, `.agents/skills/`). Standard oficial.
2. **NO borrar las junctions ocultas** (`.opencode/agent`, `.opencode/skill`). opencode 1.17.x las escanea por backwards compat.
3. **Frontmatter agentes**: `description` (required), `mode: subagent` (required), `permission:` (recomendado). `name` se infiere del filename.
4. **Frontmatter skills**: `name` + `description`. Description third person, 1-1024 chars, "Use when...".
5. **Slash commands en `.md` con frontmatter** (no JSON): `description` + `agent`. `agent` enruta a un especialista.

## Que NO hacer

- No crear `tsconfig.json` ni archivos de build en el pack.
- No incluir `model` ni `small_model` en opencode.json (cada usuario configura el suyo). Si lo agregas, sera el default para todos los agentes — avisar antes.

## Plugins

**npm**: ninguno. dcp, pty y vibeguard eran de la API V1 y se retiraron — en V2 cargaban sin ejecutar. `.opencode/package.json` queda sin dependencias.

**Local** (auto-cargado desde `.opencode/plugins/`): `hookify.ts` con 2 hooks:
- **SecretBlocker** (strict) — bloquea writes a `.env`/`*.key`/`*.pem`/`id_rsa*`/etc (allowlist para `.env.example`)
- **DestructiveWarner** (soft) — loguea `rm -rf /`, `git push --force`, `DROP TABLE`, etc a `.opencode/logs/destructive.log` (gitignored). NO bloquea — user confirma via flujo normal.

**Auto-install**: nada que instalar. `hookify.ts` se auto-carga y la config del proyecto la genera `init-opencode.js` a partir del perfil detectado.

## Skills y agentes custom del usuario

`npx skills add <owner>/<repo>@<skill>` → skills se instalan en `.agents/skills/<name>/SKILL.md`. opencode las descubre via `<available_skills>`. `permission.skill: "allow"` global garantiza que los agentes puedan cargarlas.

## Project docs

Toda doc del proyecto vive en `docs/`. Un solo lugar, facil de llevar (rsync, tar, git). **Por que no `.opencode/`**: el pack es template, se copia entero. Mezclar contenido del proyecto con el pack hace que `cp -r .opencode` traiga basura. `docs/` es project-only.

Naming: PRDs → `docs/prds/{YYYY-MM-DD_HHMM}-{name}.prd.md` · plans → `docs/plans/...` · reports → `docs/reports/...` · audits → `docs/audits/...` · threat models → `docs/security/threat-models/{YYYY-MM-DD_HHMM}-{slug}.threat-model.md` · snapshots → `docs/sessions/{YYYY-MM-DD}-{slug}.md` · recovery state → `docs/state/{command}-{ISO-timestamp}.json` · instincts → `docs/instincts/{YYYY-MM-DD}-{slug}.instinct.json`. Detalle completo en `.opencode/CONVENTIONS.md`.

## Memoria de sessions (4 capas)

| Capa | Que vive | Cuando se carga | Tamanio |
|------|----------|-----------------|---------|
| 1 | AGENTS.md + docs/PROJECT.md | siempre | ~2K tokens |
| 2 | docs/sessions/LATEST.md | al `/session-start` o auto al cerrar | ~1-3K tokens |
| 3 | Skills on-demand, files especificos, sub-agents | cuando se necesitan | variable |
| 4 | Full git history, todos los PRDs/plans, instincts | nunca al contexto | disco |

**Regla**: todo lo que pueda vivir en disco → disco. Solo lo "vivo" va a contexto.

## Agent Orchestration

**Immediate agent usage** (no user prompt needed): complex features → `planner` · code just written → `code-reviewer` · bug fix or new feature → `tdd-guide` · architectural decision → `architect`.

**Parallel task execution**: SIEMPRE usar parallel Task para ops independientes. Multi-perspective analysis para problemas complejos (factual/senior/security/consistency sub-agents). Cada sub-agent corre en su propio context, primary sintetiza outputs.
