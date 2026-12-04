---
prd: docs/prds/2026-12-04_1845-router-token-diet.prd.md
status: PASS-WITH-NITS
score: 90
created: 2026-12-04_1855
---

# Spec Lint — router-token-diet

| # | Regla | Severidad | Línea | Problema | Fix sugerido |
|---|---|---|---|---|---|
| 1 | Detalle de implementación (E) | WARN | 95-115, 151-161 | Los FR/NFR y el File Layout nombran archivos, scripts y flags concretos (`measure-tokens.js`, `evals/cases/router-rows.json`, `E12`, `battery-meta-test`) | Es el PRD del propio pack y esos archivos son el producto, no un detalle de `/plan`; si se quiere lint 100, mover los paths a `/plan` y dejar el criterio en "el artefacto de despacho" |

- FAIL: 0 · WARN: 1 · Criterios: 20 (con EARS/SHALL: 20)

## Notas de la corrida

- **Regla A (palabras vagas)**: 0 hallazgos en `## Objective`, `## Success Criteria` y los AC. Única ocurrencia de cuantificador vago en todo el archivo: "un par de filas nuevas" en `## Baseline medido`, que es contexto y no criterio (la excepción de `## Assumptions`/`## Risks` no aplica, pero tampoco es un AC).
- **Regla B (medibilidad)**: 8/8 AC con umbral u observable concreto (bytes, exit codes, `routerTokens ≤ 2,500`, 6/6 veredictos, 0 llamadas API, 0 filas faltantes).
- **Regla C (EARS/modalidad)**: 20/20 criterios con `SHALL` o `SHALL NOT`. Dos formas se corrigieron antes de emitir el veredicto: AC-3 decía "el detalle SHALL no figurar" (prohibición mal formada) y AC-6 metía un `SHALL` dentro de un condicional; ahora es `IF un caso baja, ... SHALL revertirse`. Los FR pasaron de "debe" a `SHALL` y los NFR de frase nominal a "el sistema SHALL ...".
- **Regla D (secciones)**: 7/7 presentes y no vacías — `Status`, `Objective`, `Success Criteria` (8), `Out of Scope` (5), `Assumptions` (3), `Risks` (5), `Delivery Milestones` (5).
- **Regla E (anti-patrones)**: 0 `TBD`, 0 criterios contradictorios, 0 duplicados. 1 WARN por paths, ver tabla.
- **Evidencia**: cada AC tiene fila en `### Evidencia por AC` con el chequeo que lo decide; los GWT y NFR heredan la evidencia de su AC.

## Gate

PASS-WITH-NITS: el spec pasa a `/plan`; el WARN de paths se resuelve en el plan (allí sí corresponde nombrar archivos) y no bloquea la planificación.
