# 2026-12-04 — Auditoría de pendientes del pack

## Objetivo

Responder: ¿qué queda pendiente en agents, skills, commands y plugins? Sin tocar código de producto.

## Qué se hizo

1. Batería completa (10 suites) → **todo en verde**.
2. Inspección de docs: PRD/plan del router, `PENDIENTES.md`, `PROJECT.md`, manuales, estado del plan.
3. Cierre del Bloque A: rastro documental alineado con el estado real.

## Estado verificado (2026-12-04)

| Chequeo | Resultado |
|---|---|
| `lint-docs` | R1–R7 = 0 · 289 md |
| `counts --check` | exit 0 |
| `wiring-test` | 8/8 · 90 agents / 75 commands / 62 skills |
| `validate-frontmatter` | 546 PASS · 0 fail |
| `smoke-test` | 35/35 |
| `installer-test` | 49/49 |
| `eval-static` | 13/13 |
| `battery-meta-test` | 26/26 |
| `eval-live-lint` | 54 casos · 0 fallos |
| `measure-tokens` | suelo 30 % PASS · meta 40 % OPEN · boot 2064 tok |

Router: 9.655 B / 2.414 tok · `router-detail` 5.870 B · coste por despacho 14.011 tok (−31,3 %).

## Cambios de esta sesión

- `pack-reference` gana la sección «Router de despacho» → cierra **AC-7** del PRD.
- PRD router-token-diet: `Status: APPROVED`, AC-1..5/7/8 marcados, AC-6 pendiente.
- Plan: Fase 5 → HECHA; Fase 6 documenta la baseline "antes" (`live-node-latest.json`).
- `state/plan-*.json`: `currentPhase: 6`, fases 1–5 completadas.
- `PROJECT.md`: refresh manual (conteos 90/75/62/25, glosario, notas de router).
- `PENDIENTES.md`: reescrito con el estado real y el nuevo **P8**.
- `.gitignore`: `.agents/mcp.json` ignorado; `evals/results/*` con excepción `!evals/results/baselines/`.
- `docs/LEARNING.md` creado.
- **P8 cerrado**: `project-init.js --refresh` (5 defectos) + test de regresión en `smoke-test` (fixture CRLF, doble refresh). 35/35.
- **`eval-live --compare`** (PRD `2026-12-04_2052`): baseline por `(stack, modelo)` versionada, `--save-baseline` (importar o tras corrida completa), `--compare` sin API, guard de modelo distinto (exit 4), 3 controles negativos en `battery-meta-test` (26/26). Baseline del 02-dic ya importada.
- **Evidencia AC-6 (parcial)**: «antes» con `deepseek-v4.1-flash-free` sobre el pack de `934000d` (router viejo, worktree) → **L01–L06 6/6 PASS** en 211 s, guardado como baseline parcial con `--allow-partial-baseline`. El «después» abortó en L01 con 429 (`provider.free-limit`) → exit 3, 0 casos, baseline intacta.

## Pendiente al cerrar

- **P7 / AC-6**: «antes» listo por dos vías (`mimo` 02-dic suite completa; `deepseek` 6/6 sobre `934000d`). Falta el «después»: 6 llamadas con `mimo` (recomendado) y `--compare` → 0. **Pendiente a mano por decisión del usuario, sin reintento automático.** Bloqueada por 429.
- **P8**: cerrado. `project-init.js --refresh` preserva manuales, overrides y descripción, y es idempotente. Test de regresión en `smoke-test` (fixture CRLF, doble refresh); validado contra `HEAD` → las 3 aserciones fallan con el código viejo.
- **P4**: meta 40 % de boot → recomendación de re-scope a `dispatchCost ≤ 15.000`.
- **P5**: Nivel 2, 0 corridas (54 casos listos).
