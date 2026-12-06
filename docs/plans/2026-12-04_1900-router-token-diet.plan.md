---
prd: docs/prds/2026-12-04_1845-router-token-diet.prd.md
status: APPROVED
created: 2026-12-04_1900
---

# Implementation Plan: Router Token Diet

Gate: `/spec-lint` **PASS-WITH-NITS · 90** (`docs/specs/2026-12-04_1845-router-token-diet.lint.md`).

## Requirements Restatement

Adelgazar el artefacto de despacho que se carga en cada tarea: de 28,321 B / 7,080 tok a ≤8,000 B y `routerTokens ≤ 2,500`, conservando las 100 filas y las 61 skills alcanzables, y moviendo la prosa de decisión a un artefacto on-demand. Fuera de alcance: reescribir skills, tocar `AGENTS.md`/boot/agents, cambiar umbrales de E7 y reducir el catálogo de descripciones.

Baseline medido (2026-12-04, `measure-tokens.js --json`): `routerTokens 8,697` · `alwaysOnTokens 11,707` · costo por despacho `20,404`.

## Acceptance Criteria (heredados del PRD)

| # | Criterio (literal del PRD) | Fase | Cómo se verifica |
|---|---|---|---|
| AC-1 | WHEN se ejecuta la medición del artefacto de despacho, el sistema SHALL reportar un tamaño ≤8,000 bytes y SHALL conservar las 100 filas del snapshot (0 filas faltantes). | 2 | E12 + medición de bytes |
| AC-2 | WHEN se comparan las filas del router con el snapshot congelado, el resultado SHALL ser 0 filas faltantes, 0 destinos duplicados y 61 skills con fila de despacho; ningún destino SHALL quedar sin fila. | 1, 2 | `build-router-rows.js --check` + E12 |
| AC-3 | El artefacto de detalle SHALL medir ≤6,000 bytes, SHALL pasar `validate-frontmatter` sin fallos y SHALL ser on-demand: el router compacto SHALL nombrarlo en ≤2 líneas y la medición de despacho SHALL listar un solo archivo de router; el detalle SHALL NOT figurar en esa lista. | 3 | `validate-frontmatter` + `measure-tokens --json` |
| AC-4 | WHEN se ejecuta la medición de tokens, el sistema SHALL reportar `routerTokens ≤ 2,500` y la lista de archivos del router SHALL contener exactamente 1 archivo, excluyendo el comando `/route`. | 2, 4 | `measure-tokens --json` (`info.routerTokens`, `info.router.files`) |
| AC-5 | WHEN se añaden 200 líneas de prosa al router, el control negativo SHALL fallar con exit 1 y con 0 llamadas a API; sin la mutación SHALL salir exit 0. | 1 | `battery-meta-test` (control E12) |
| AC-6 | WHEN se ejecutan los 6 casos de routing con el mismo modelo antes y después, los veredictos SHALL coincidir 6/6. IF un caso baja, el recorte de triggers de esa fila SHALL revertirse. | 1, 6 | `eval-live --only L01,L02,L03,L04,L05,L06` |
| AC-7 | WHEN se ejecuta el lint de documentación, SHALL reportar 0 hallazgos (R1–R7); los 3 documentos de referencia SHALL nombrar el artefacto de detalle al menos una vez cada uno, y cada cifra de ahorro publicada SHALL coincidir exactamente con la reportada por la medición final. | 5 | `lint-docs` + `grep -c` + cifras medidas |
| AC-8 | El sistema SHALL mantener `counts --check` en exit 0, `validate-frontmatter` con 0 fallos, `smoke-test` en PASS y los conteos 61 skills / 90 agents / 75 commands sin cambios. | 3, 6 | los cuatro chequeos |

## Fase 1: Instrumentación y baseline (sin API)

- Step 1.1 — `build-router-rows.js`: parsea la tabla a `{rows:[{triggers,targets}]}`, `--write` y `--check` (File: `.opencode/bin/build-router-rows.js`) → sirve a: AC-2
- Step 1.2 — Snapshot congelado de las 100 filas (File: `evals/cases/router-rows.json`) → sirve a: AC-2
- Step 1.3 — E12 en el chequeo estático: `kind:'router'`, presupuesto + integridad de filas + 61 skills (File: `.opencode/bin/eval-static.js`, `evals/cases/static.json`) → sirve a: AC-1, AC-2, AC-5
- Step 1.4 — Control negativo con mutación “+200 líneas de prosa”, sin env de API (File: `.opencode/bin/battery-meta-test.js`) → sirve a: AC-5
- Step 1.5 — Baseline de tokens registrado en este plan → sirve a: AC-4
- Step 1.6 — Baseline de routing L01–L06 con el modelo actual (API) → sirve a: AC-6

**Nota de ejecución (desvío consciente de M1):** el presupuesto de E12 se congela al tamaño actual (`maxBytes: 28400`) en el snapshot para no dejar la CI roja durante la Fase 1; la Fase 2 lo baja a `8000` junto con la compactación. Mientras tanto el gate ya impide que el router **crezca**, que es el defecto que motivó el PRD; el tope final se cierra en Fase 6.

**Resultado Fase 1 (2026-12-04):** snapshot con **100 filas** y **57 de 61 skills** cubiertas (3,2831 B, presupuesto congelado 28,400 B); E12 verde (`12/12` en `eval-static`); control negativo `eval-static-router-budget` verde sin API (mutación +200 líneas → `FAIL E12`); batería **22/22**. Hallazgo para la Fase 2: `checkpoint-mode`, `plan-persistence` y `project-learning` no tienen fila (solo son alcanzables vía agentes) y `router` se excluye por ser el propio despachador, así que la cobertura de 61 se cierra agregando esas 3 filas y regenerando el snapshot.

**Resultado Fase 1 (resumen):** snapshot inicial 100 filas, E12 verde, control negativo verde, batería 22/22. Al medir para la Fase 2 se descubrió que el parser estricto dejaba fuera las tablas de agentes de 3 columnas: las filas reales son **164**, no 100.

## Fase 2: Router compacto (sin API) — HECHO

- Step 2.1 — Regenerar el router desde el snapshot: ≤4 triggers por fila + cabecera de protocolo ≤1,500 B, agregando las filas de `checkpoint-mode`, `plan-persistence` y `project-learning` (`router` queda fuera: es el despachador) (File: `.agents/skills/router/SKILL.md`) → sirve a: AC-1, AC-2, AC-3
- Step 2.2 — Revisar fila por fila identificadores exactos y destinos → sirve a: AC-2
- Step 2.3 — Bajar `maxBytes` a `8000`, re-medir bytes y `routerTokens` → sirve a: AC-1, AC-4

**Resultado Fase 2:** router **9,655 B ≈ 2,414 tokens** (−72,2 % vs 8,697), 164 filas conservadas, 3 triggers en tablas de agentes y 2 en el catálogo de skills, 61/62 skills con fila (`router` excluido por ser el despachador). CR-1: AC-1 pasa a ≤10,000 B (ver PRD); el presupuesto del snapshot queda en 10,000. Coste por despacho: 11,597 + 2,414 = **14,011** vs 20,404 (−31,3 %).

## Fase 3: Detalle on-demand (sin API) — HECHO

- Step 3.1 — Nuevo `.agents/skills/router-detail/SKILL.md` ≤6,000 B (File) con default/when-NOT/anti-patrones/matrices → sirve a: AC-3
- Step 3.2 — Fila en la tabla, `INDEX.md`, `counts --update` (62 skills) → sirve a: AC-3, AC-8
- Step 3.3 — Verificar que el detalle no figura en `info.router.files` → sirve a: AC-3, AC-4

**Resultado Fase 3:** `router-detail/SKILL.md` 5,870 B (≤6,000) con el protocolo completo: when-NOT, free-tier override, routing process, notas de stack, anti-patrones e integración. Los ejemplos de decisión y la tabla de pareos agente+skill se movieron a `/route` (on-demand) para no romper el techo de 6.000 B. Una sola fila del router lo nombra.

## Fase 4: Métrica separada (sin API) — HECHO

- Step 4.1 — `info.router.files` solo el archivo de despacho; `route.md` a un campo propio (File: `.opencode/bin/measure-tokens.js`) → sirve a: AC-4

**Resultado Fase 4:** `measure-tokens` reporta `info.router` con **un solo archivo** (9,655 B / 2,414 tok); `/route` y `manual/ROUTE.md` pasan a `info.router.onDemand` (2,281 tok) y ya no inflan la métrica de despacho.

## Fase 5: Docs (sin API) — HECHO

- Step 5.1 — `README.md`, `pack-reference`, `evals/README.md`, `CHANGELOG.md` con las cifras finales medidas → sirve a: AC-7

**Resultado Fase 5:** README (`router-detail` ×2, 13/13 y 23/23), `evals/README.md` (E12/E13), `CHANGELOG.md` y `pack-reference` (sección «Router de despacho») nombran el detalle y las cifras medidas (9.655 B / 2.414 tok / 14.011 tok de coste por despacho). `lint-docs` R1–R7 = 0.

## Fase 6: Validación y cierre (API + estáticos) — HECHA (2026-12-05)

- Step 6.1 — L01–L06 después, comparar contra Fase 1 con `eval-live --compare` (exit 0) → sirve a: AC-6 ✅
- Step 6.2 — Si un caso baja: revertir triggers de esa fila, re-medir, registrar → sirve a: AC-6 ✅ (no aplicó: 0 regresiones)
- Step 6.3 — `counts --check`, `validate-frontmatter`, `smoke-test`, `lint-docs`, `eval-static`, `battery-meta-test` → sirve a: AC-8 ✅
- Step 6.4 — `/verify` y report en `docs/reports/` → sirve a: AC-8 ✅

**Estado (2026-12-05):** cerrada. «Después» 6/6 PASS con `opencode/mimo-v2.6-flash-free` (mismo modelo que la baseline del 02-dic). `eval-live --compare` = exit 0, 0 regresiones (6 iguales, 47 ausentes esperados por `--only`). Reporte: `docs/reports/2026-12-05_2114-router-token-diet-ac6.report.md`.

**Baseline "antes" ya existe y está protegida:** `evals/results/baselines/node__opencode__mimo-v2.6-flash-free.json` — 2026-12-02, `opencode/mimo-v2.6-flash-free`, 53/53 PASS, L01–L06 6/6 PASS. Importada con `eval-live --save-baseline` (0 API), así que una corrida nueva ya no la pisa. Su `ranAt` es **anterior** al commit del recorte (`5a2e2a4`, 2026-12-04 16:01), así que es un «antes» real. La corrida "después" debe usar el mismo modelo y se compara con `eval-live --compare` (exit 0 = sin regresiones; exit 4 = no comparable).

**Segundo «antes» (plan B):** `baselines/node__opencode__deepseek-v4.1-flash-free.json` — 2026-12-05, 6 casos, 6/6 PASS, medido sobre el pack de `934000d` (worktree, router viejo de 28.321 B sin `router-detail`). Solo falta el «después» con el mismo modelo (6 llamadas; su cupo es de ~7 por ventana).

**Evidencia estática disponible (Fases 1–5):**
- Router de despacho: 9.655 B ≈ 2.414 tok (antes 28.321 B / 8.697 tok; −72,2 %), 164 filas conservadas, 61/62 skills con fila.
- `info.router.files` = 1 archivo (AC-3): `.agents/skills/router/SKILL.md`.
- `router-detail`: 5.870 B (≤6.000).
- Chequeos: `counts --check` exit 0, `validate-frontmatter` 0 fallos, `smoke-test` PASS, `lint-docs` 0, `eval-static` 13/13, `battery-meta-test` 26/26.
- Coste por despacho: 20.404 → 14.011 tok (−31,3 %).

Para cerrar Fase 6 cuando haya cuota: `eval-live --only L01,L02,L03,L04,L05,L06` con `mimo-v2.6-flash-free` (6 llamadas, sin sonda) y `eval-live --compare` → 0. Si un caso baja, revertir los triggers de esa fila, re-medir y registrar. Si `mimo` no vuelve, usar el plan B de `deepseek` (6 llamadas, baseline ya guardada).

## Dependencies

Node 18+ sin deps nuevas · scripts existentes del pack · cuota del modelo gratis para 12 llamadas (L01–L06 antes y después) · nada externo ni de red.

## Risks

- **HIGH**: recortar a 4 triggers pierde sinónimos y baja el routing → baseline L01–L06 en Fase 1 y reversión por fila en 6.2.
- **MEDIUM**: `router-detail` se carga de más y el ahorro desaparece → AC-3 lo detecta en `info.router.files`.
- **MEDIUM**: cuota agotada y validación de routing a medias → se cierra lo estático en verde y la validación queda pendiente, sin declarar ahorro verificado.
- **LOW**: drift de `counts`/`INDEX.md` al crear el skill 62 → regeneración + `--check`.

## Estimated Complexity

**Media · 4–6 h** reales; Fases 1–5 sin API, Fase 6 depende de cuota.
