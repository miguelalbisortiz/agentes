---
description: "Workflow completo para feature nueva. Encadena: /orchestrate (PRD → /threat-model → /spec-lint → /plan) → /tasks → implement → /verify → report → audit → /trace → /definition-of-done. Para features con PRD."
agent: build
---

# Flow: Feature

Workflow completo para implementar una feature: $ARGUMENTS

## Cadena automatica

```
orchestrate (PRD → threat-model → spec-lint → plan) → tasks → implement → verify → report → audit → trace → definition-of-done
```

`/tasks` no es opcional: es el gate que produce `docs/tasks/{stem}.tasks.md`, y sin él
`/trace` y `/definition-of-done` no tienen tareas que cruzar.

## Tu Task

### Paso 1 — Orchestrate

Invocar `/orchestrate "$ARGUMENTS"`. Esto:

1. Genera PRD via `prd-agent` (con intent map y confirmation).
2. Valida el PRD con `/threat-model` (STRIDE del diseño cuando toca auth, datos, archivos o terceros) y `/spec-lint` (gate antes de planificar).
3. Genera plan via `planner`.
4. Desglosa el plan en tareas con `/tasks` (gate: plan `APPROVED`).
5. Despues de aprobacion del user, implementa (puede invocar `tdd-guide`, `code-reviewer`, etc).
6. Genera report al cerrar (Phase 4 obligatoria).

El orquestador maneja los sub-pasos internamente. Tu solo lo invocas y esperas.

### Paso 2 — Verify

Despues de que el orchestrate complete (incluso si tuvo nits), correr `/verify`.

Si **FAIL**: el flow se detiene. Volver al orchestrate o abrir quick-prd para cada falla.
Si **PASS** o **PASS-WITH-NITS**: continuar.

### Paso 3 — Report consolidation

Si el orchestrate ya genero report, este se actualiza con los resultados del verify.

Si no hay report todavia (caso raro), generarlo manualmente con el template.

### Paso 4 — Audit

Invocar `/audit-report {name}`.

Si **FAIL**: documentar las fallas y volver al orchestrate para plan de correccion.
Si **PASS** o **PASS-WITH-NITS**: continuar al Paso 5.

### Paso 5 — Trace y Definition of Done

Correr `/trace` (matriz criterios PRD ↔ tareas ↔ tests) y después `/definition-of-done`, que cruza `/verify` + `/audit-report` + `/trace` en un veredicto PASS/NO-CLOSE.

Si **NO-CLOSE**: no se commitea. Documentar qué evidencia falta y volver al eslabón que la produce (`/verify`, `/audit-report` o `/trace`).
Si **PASS**: el ciclo está cerrado y recién ahí se propone el commit.

## Salida final

```
Feature completada.

Resumen:
- PRD:      docs/prds/{name}.prd.md
- Plan:     docs/plans/{name}.plan.md
- Tasks:    docs/tasks/{name}.tasks.md
- Report:   docs/reports/{name}.report.md
- Auditoria: [PASS / PASS-WITH-NITS / FAIL]

Criterios PRD: X/Y pass
Agentes usados: prd-agent, planner, tdd-guide, code-reviewer, ...
Archivos: N modificados

Siguiente: `/trace` → `/definition-of-done` (sin su PASS no hay commit; vuelve al eslabón que falte)
------------

Después del PASS de `/definition-of-done`: commit (espera instrucción explícita del user).
```

## Cuando usar

- Feature nueva con ambiguedad que requiere intent map.
- Feature con multiples criterios de exito.
- Feature que toca >3 archivos.
- Cualquier cosa que justifique un PRD formal.

## Cuando NO usar

- Bug fix chico (usar `/flow-bugfix`).
- Refactor sin cambio de comportamiento (usar `/flow-refactor`).
- Security review de codigo existente (usar `/flow-security`).
- One-liner (no usar flow, hacer directo).

---

## State Persistence (REQUIRED)

This flow writes to `docs/state/` so it can be resumed after interruption. See `docs/state/README.md` for the schema.

```bash
# At flow start
STATE="$(node .opencode/bin/state.js init flow-feature "$ARGUMENTS" [<prd-path>])"
# $STATE holds the path printed by init; reuse it in the calls below

# After each phase — growing phase number (1, 2, ...); readable name goes in the JSON
node .opencode/bin/state.js update "$STATE" 1 '{"phase":"<phase-name>","agentsInvoked":["..."],"filesModified":["..."]}'

# On success
node .opencode/bin/state.js complete "$STATE"

# On error
node .opencode/bin/state.js fail "$STATE" "<error message>"
```

The flow is resumable: if interrupted, `/session-start` detects active states in `docs/state/` and offers to resume from `currentPhase`.