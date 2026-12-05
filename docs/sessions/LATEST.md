# 2026-12-04 — Auditoría de pendientes del pack

> Snapshot más reciente. Copia de `docs/sessions/2026-12-04-pack-pending-audit.md`.

## Estado

- Repo `D:\open` · `HEAD` = `e6628b2` · **cambios sin commitear** (P8, `--compare`, docs).
- Batería completa en verde: lint-docs 0 (289 md) · counts 0 · wiring 8/8 · frontmatter 546 · smoke 35/35 · installer 49/49 · eval-static 13/13 · battery-meta 26/26 · eval-live-lint 54/54.
- Router: 9.655 B / 2.414 tok · detalle 5.870 B · despacho 14.011 tok (−31,3 %).

## Pendiente

1. **P7 (AC-6)** — bloqueada por cuota y **dejada pendiente a mano** (sin reintento automático). Dos «antes» ya guardados: `mimo` (02-dic, 53/53, anterior al commit del router → válido) y `deepseek` (6/6, pack de `934000d`). Falta el «después»: 6 llamadas con `mimo` (recomendado) y `--compare` → 0.
2. **P8** — cerrado: `project-init.js --refresh` (5 causas: CRLF, estado, secciones extra, overrides, degradaciones) + test de regresión en `smoke-test` (fixture CRLF, doble refresh, idempotencia).
3. **P4** — meta 40 % de boot; recomendación: re-scopear a `dispatchCost ≤ 15.000`.
4. **P5** — Nivel 2 sin corridas (54 casos listos).
5. **Commit** — todo el trabajo de la sesión sigue sin commitear.

## Próximo paso

Cuando el usuario lo pida: cerrar P7 con la ventana de `mimo` y reutilizarla para el Nivel 2.
