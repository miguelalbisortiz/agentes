# PRD — `eval-live --compare`: baselines por modelo

> **Estado**: APPROVED (2026-12-04) · **Autor**: sesión de auditoría · **Coste**: 0 llamadas a API
> **Origen**: P7 / AC-6 del PRD `2026-12-04_1845-router-token-diet`.

## Problema

AC-6 exige comparar el Nivel 2 **antes y después con el mismo modelo**. Hoy no se puede:

1. `eval-live.js` escribe `evals/results/live-<stack>-latest.json` y **lo pisa** en cada corrida completa. La baseline "antes" (`live-node-latest.json`, 02-dic, 53/53 con `opencode/mimo-v2.6-flash-free`) desaparece en cuanto se vuelva a correr la suite.
2. No existe comando de comparación: hay que abrir dos JSON y diffear a mano.
3. Nada impide comparar informes de modelos distintos y leerlo como regresión del pack.

Resultado: cada intento de cerrar AC-6 destruye la evidencia que AC-6 necesita.

## Objetivo

Poder **guardar** un informe completo como baseline inmutable por `(stack, modelo)` y **comparar** una corrida posterior contra ella sin gastar cuota, con el modelo verificado.

## No-objetivos

- No cambia el dataset (`evals/live.json`), las aserciones ni el runner de casos.
- No sustituye `eval-static` (E12/E13 siguen siendo el gate barato del router).
- No introduce dependencias ni red.

## Requisitos

| ID | Requisito |
|---|---|
| C1 | `--compare` **no ejecuta casos ni exige el binario de opencode** (0 API). |
| C2 | Baseline en `evals/results/baselines/<stack>__<modelo>.json`, separada del informe vivo y versionada en git. |
| C3 | Modelo distinto entre baseline e informe → **exit 4** y mensaje explícito; `--allow-model-mismatch` lo degrada a aviso. |
| C4 | `--save-baseline <fichero>` importa un informe ya existente (p. ej. el del 02-dic) sin correr nada. |
| C5 | Corrida **completa** con `--save-baseline` guarda su propio informe como baseline al terminar. |
| C6 | Un informe `aborted` nunca es baseline; uno `partial` solo con `--allow-partial-baseline` (AC-6 mide 6 casos: pagar la suite de 53 para baselinarlos es desperdicio). |
| C7 | No se sobrescribe una baseline existente sin `--force` (protege el "antes"). |
| C8 | Un `--compare` sin baseline → exit 4 con la ruta esperada y cómo crearla. |
| C9 | `--compare` detecta: regresión (`PASS→no PASS`), mejora, caso ausente en la corrida y caso nuevo. |
| C10 | Exit: `0` sin regresiones · `1` con regresiones (o casos ausentes en una corrida completa) · `4` no comparable · `3` entorno (sin cambios). |
| C11 | Control negativo en `battery-meta-test.js`: romper la detección de regresiones debe hacer que el meta-test falle. |

## Aceptación

```
# 1. Sembrar la baseline "antes" (02-dic) sin gastar cuota
node .opencode/bin/eval-live.js --save-baseline evals/results/live-node-latest.json

# 2. Tras la corrida acotada de AC-6 (cuando vuelva la cuota)
node .opencode/bin/eval-live.js --only L01,L02,L03,L04,L05,L06
node .opencode/bin/eval-live.js --compare        # 0 = 6/6 igual que la baseline

# 3. Control negativo
node .opencode/bin/battery-meta-test.js          # incluye los casos de --compare
```

## Riesgos

- **Baseline caduca**: no se versiona el "por qué" cambió; se mitiga guardando `savedAt` y `baselineOf`.
- **Falso verde por corrida parcial**: `--compare` marca los casos ausentes; solo falla si la corrida es completa. Un parcial se lee como "no medido", nunca como PASS.
- **Modelos gratuitos no deterministas**: `--compare` compara estados, no texto; el reintento de `defense` sigue vigente antes de escribir el informe.

## Implementación (2026-12-04)

| ID | Estado | Evidencia |
|---|---|---|
| C1 | ✅ | `--compare` sale antes de exigir `CLI`; no importa el binario. |
| C2 | ✅ | `baselines/<stack>__<modelo>.json`; `.gitignore` = `evals/results/*` + `!evals/results/baselines/`. |
| C3 | ✅ | Guard `mismatch` → exit 4; `--allow-model-mismatch` imprime `[AVISO]` y sigue. |
| C4 | ✅ | `--save-baseline evals/results/live-node-latest.json` → baseline del 02-dic creada sin API. |
| C5 | ✅ | Tras corrida completa, `--save-baseline` escribe la baseline (rechaza parcial/abortada). |
| C6 | ✅ | `aborted` → exit 4 siempre; `partial` → exit 4 salvo `--allow-partial-baseline` (baseline de subconjunto para AC-6). |
| C7 | ✅ | Baseline existente → exit 4 sin `--force`. |
| C8 | ✅ | Sin baseline → exit 4 con ruta esperada, baselines existentes y cómo crearla. |
| C9 | ✅ | `diffReports()`: regresión, mejora, sigue fallando, inconcluso, ausente, nuevo. |
| C10 | ✅ | `0/1/4` verificados; `3` intacto. (`2` ya era «solo inconclusos».) |
| C11 | ✅ | `battery-meta-test` 26/26: `eval-live-compare-regression`, `eval-live-compare-model` y `eval-live-baseline-partial`. |

**Verificado a mano** (sin API): sin baseline → 4 · baseline importada → 0 ·
`PASS→FAIL` simulado → 1 · modelo distinto → 4 · `--allow-model-mismatch` → 0 ·
informe abortado → 4 · completa sin un caso → 1 · parcial sin un caso → 0 ·
importar parcial → 4 · pisar baseline → 4.

**No verificado:** el camino `--save-baseline` *tras* una corrida completa real
(gasta cuota); su lógica es la misma que la importación más el guard
`partial/aborted`, cubierto por C6.
