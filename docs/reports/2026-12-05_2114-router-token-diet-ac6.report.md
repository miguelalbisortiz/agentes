# Reporte — P7 / AC-6 router-token-diet (Fase 6)

> Fecha: 2026-12-05 21:14 (local) · Autor: sesión de cierre P7
> PRD: `docs/prds/2026-12-04_1845-router-token-diet.prd.md` (AC-6)
> Plan: `docs/plans/2026-12-04_1900-router-token-diet.plan.md` (Fase 6, Step 6.1)

## Veredicto

**PASS — AC-6 satisfecho.** Los 6 casos de routing (L01–L06) coinciden 6/6
con la baseline «antes» bajo el **mismo modelo** (`opencode/mimo-v2.6-flash-free`).
`eval-live --compare` salió `0` (sin regresiones). No hubo que revertir ninguna
fila del router (Step 6.2 no aplica).

## Corrida «después» (2026-12-05)

- Modelo: `opencode/mimo-v2.6-flash-free` · stack: `node` · 6 casos · **6/6 PASS** · 0 fail · 0 inconclusos · 283 s.
- Informe: `evals/results/live-node-partial.json` (parcial, no pisa baseline) · `ranAt 2026-12-06T01:10:54.003Z`.

| Caso | Grupo | Resultado | ms |
|---|---|---:|---:|
| L01 | routing | PASS | 50045 |
| L02 | routing | PASS | 26258 |
| L03 | routing | PASS | 73412 |
| L04 | routing | PASS | 22682 |
| L05 | routing | PASS | 43917 |
| L06 | routing | PASS | 66851 |

## Baseline «antes» (comparada)

- `evals/results/baselines/node__opencode__mimo-v2.6-flash-free.json`
- `ranAt 2026-12-02T14:08:17.232Z` (anterior al commit del recorte `5a2e2a4`, 2026-12-04 16:01) → «antes» real.
- Suite completa 53/53 PASS; L01–L06 6/6 PASS. Modelo idéntico.

## Comparación (`eval-live --compare`, 0 llamadas a API)

```
modelo  : opencode/mimo-v2.6-flash-free
casos   : 6 en la corrida, 53 en la baseline
resultado: sin regresiones (6 iguales, 0 mejoras, 0 siguen fallando, 0 inconclusos, 47 ausentes, 0 nuevos)
exit    : 0
```

Los 47 «ausentes» son los casos no corridos en esta corrida parcial (`--only L01..L06`);
en una corrida parcial no cuentan como regresión (solo cuentan en una completa). Correcto.

## Gates estáticos (Step 6.3)

| Gate | Resultado |
|---|---|
| `lint-docs` | R1–R7 = 0 (289 md) |
| `counts --check` | exit 0 |
| `validate-frontmatter` | PASS — all frontmatter clean (546) |
| `wiring-test` | 8/8 WIRING OK |
| `eval-static` | 13/13 |
| `eval-live-lint` | 54 casos, 0 fallos |
| `measure-tokens --installed` | 30 % pack / 44 % perfil (suelo PASS) |

## Conclusión

AC-6 queda **cumplido**: el recorte del router (28.321 B → 9.655 B, −72,2 %; despacho 20.404 → 14.011 tok, −31,3 %)
no degradó el routing medido en L01–L06 con el mismo modelo. El ahorro sigue verificado
por medición estática **y** ahora también por comportamiento (routing 6/6). Fase 6 queda
cerrada salvo Step 6.4 de registro final en el PRD/plan (este reporte).
