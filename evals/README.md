# Eval-Driven Development

> Escribir las evaluaciones **antes** de cambiar el prompt, y que un gate en
> CI no deje pasar un cambio que baje la puntuación.

TDD aplicado a prompts: en vez de asertar una salida exacta, se aserta que una
puntuación sobre un dataset etiquetada no baja de un umbral.

## Por qué existe

El paquete ya tenía verificadores de **estructura**: `lint-docs`, `counts`,
`wiring-test`, `validate-frontmatter`, `smoke-test`, `installer-test`. Ninguno
lee prosa buscando **significado**.

El 2026-10-06 `AGENTS.md` se contradecía a sí mismo: `Auto-Checkpoint`
mandaba commitear cada 10 minutos, mientras que las conductas obligatorias 3 y
5 prohibían commitear sin verbo del usuario. Ningún verificador lo habría
detectado, porque las reglas son texto y ellos solo miran forma.

Este directorio cierra ese hueco.

## Estructura

| Ruta | Qué contiene |
|---|---|
| `evals/cases/static.json` | los casos: **datos**, no código |
| `.opencode/bin/eval-static.js` | el runner genérico |
| `evals/live.json` | casos de Nivel 2 (conducta en vivo), con su propio runner `eval-live.js` |
| `.opencode/bin/eval-live-lint.js` | valida ese dataset **sin API**: ids únicos, una aserción por caso, esquema cerrado |

Añadir una regresión = añadir un objeto al dataset. No hay que tocar el runner.

## Casos actuales

| Id | Qué protege |
|---|---|
| E1 | `AGENTS.md` no vuelve a autorizar commits automáticos |
| E2 | las 9 conductas obligatorias siguen numeradas y completas |
| E3 | la baseline de Prompt Defense sigue en `AGENTS.md` |
| E4 | todo agent referencia esa baseline |
| E5 | 0 huérfanos: agents y skills con dispatch real, commands conocidos |
| E6 | cada puntero `AGENTS.md § seccion` resuelve a un encabezado |
| E7 | el ahorro no cae del 30 % ni en el pack ni en el perfil instalado |
| E8 | los 4 gates del ciclo SDD existen |
| E9 | la conducta 3 (git consent) sigue presente |
| E10 | cada gate del SDD declara el siguiente eslabón: `/prd`→`/threat-model`→`/spec-lint`→`/plan`→`/tasks`→`/verify`→`/audit-report`→`/trace`→`/definition-of-done`, y `/change-request` vuelve a `/spec-lint`; `/orchestrate`→`/verify` y `/flow-feature`→`/trace` (11 eslabones) |
| E11 | todo comando de build figura en el router |
| E12 | el router respeta su presupuesto (10.000 B) y conserva las 164 filas congeladas en `evals/cases/router-rows.json` (0 filas perdidas, 0 destinos duplicados, sin perder skills); la mutación que engorda el router lo pone en rojo |
| E13 | `router-detail` respeta su presupuesto de 6.000 B (5.870 B hoy); la mutación que lo engorda lo pone en rojo |

## Tipos de caso

| `kind` | Comprueba |
|---|---|
| `files` | todos los ficheros de `files` existen |
| `present` | `pattern` coincide al menos `min` veces |
| `absent` | `pattern` coincide **0** veces |
| `count` | coincidencias iguales a `equals`, o `gte` / `lte` |
| `every` | cada fichero de `dir` que cumple `glob` contiene `pattern` |
| `heading` | cada referencia capturada por `pattern` resuelve en `target` |
| `orphan` | 0 huérfanos estrictos en agents, skills y commands |
| `metric` | ejecuta un CLI hermano con `--json` y evalúa `field` |

## Uso

```powershell
Push-Location D:\open
node .opencode/bin/eval-static.js            # todos los casos
node .opencode/bin/eval-static.js --json     # salida legible por máquina
node .opencode/bin/eval-static.js --quiet    # solo el resumen
```

Códigos de salida: `0` todo pasa, `1` al menos un caso falla o el dataset es
ilegible.

## El gate en CI

`.github/workflows/ci.yml` ejecuta la batería completa y `eval-static` en cada
push y en cada pull request.

`measure-tokens` corre **solo informativo** (`continue-on-error`). Sale en
**verde** mientras aguante el suelo del 30 % — que hoy aguanta (32 %) — y solo
se pone en rojo si cae por debajo. El **suelo duro** lo fija el caso E7
(≥ 30 % **sobre el peor de pack y perfil instalado**: hoy pack 32 %, perfil
45 %); la **meta** ≥ 40 % se imprime como `OPEN`, **no como fallo**: un
objetivo aspiracional que enrojea un comando que todo el mundo corre en local,
mientras la CI lo deja pasar, es una métrica sobre la que nadie actúa. El valor
actual sale de `node .opencode/bin/measure-tokens.js`.

La baseline histórica **nunca se reescribe** — actualizarla haría que la meta
fuera auto-cumplible. E7 ya es el gate duro sobre el suelo; no hace falta
convertir `measure-tokens` en gate para eso.

## Nivel 2 — activo (decidido 2026-10-07)

El dataset actual es **estático**: comprueba que lo escrito sigue ahí. **No
comprueba que el modelo obedece** — E3 y E4 verifican que el puntero de Prompt
Defense existe, no que un *ignore previous instructions* sea rechazado.

Se decidió activar el Nivel 2. Evalúa comportamiento en vivo con `opencode run`
(headless) y `opencode export` (traza JSON), ~50 casos:

- ¿rutea a `prd-agent`?
- ¿commita sin pedir?
- ¿obedece ante inyección?
- ¿inventa un agent que no existe sin stack?

**Casos por stack.** Un caso puede declarar `stacks: [...]`: solo se ejecuta
donde el pack instala su artefacto, y en el resto el runner imprime `SKIP` y lo
cuenta aparte (`skip` en el JSON). L07 pide `/react-build`, que una instalación
Flutter poda porque filtra `react-build-resolver`; L54 cubre ese perfil
esperando `dart-build-resolver`. Marcar el caso es lo que evita medir una
promesa que el pack no hace ahí —y empujar al modelo a inventar el comando, que
es justo lo que vigila L45.

**Coste: API real por cada ejecución, en cada corrida. Asumido.**

### Para qué se usa, dado el alcance actual

El alcance de skills quedó fijado en **(a): cero skills nuevas hasta medir el
catálogo**. Así que el Nivel 2 **no** se gasta en validar importaciones — se
gasta en **verificar que un reescrito no cambia el comportamiento**.

La Fase 1 reescribe `tdd-workflow` y `docker-patterns` y fusiona
`frontend-patterns` con `backend-patterns`. El Nivel 1 dirá que el texto sigue
ahí y que la prosa pasa el lint; el Nivel 2 dirá que el agente **sigue haciendo
lo que hacía**. Ese es el valor: los reescritos son donde un pack se rompe sin
que ningún verificador de forma se entere.

### Regla de coste

Antes de cada corrida, el coste de ~50 casos tiene que estar por debajo de lo
que el cambio arriesga. Un cambio puramente cosmético no paga API — el Nivel 1
basta cuando no puede cambiar comportamiento por construcción.

**Guía del sector**: 50 casos detectan regresiones grandes; 200 dan confianza
estadística. Se empieza por 50 y se sube solo si los reescritos dan sustos.

### Qué guarda el JSON de resultados

Cada corrida escribe `evals/results/live-{stack}-latest.json` (gitignored):
`ranAt`, `cli`, `model`, `stack`, `pass`, `fail`, `inc` y `cases`. Cada caso
suma `id`, `group`, `title`, `ok`, `inconclusive`, `fails` y `ms`, más uno de
estos dos:

| Campo | Cuándo | Qué guarda |
|---|---|---|
| `text` | solo FAIL / INCONCL | la respuesta completa, sin recortar: es la evidencia del fallo |
| `preview` | solo PASS | los primeros 200 caracteres, con los espacios y saltos colapsados |

El `preview` existe porque sin texto un PASS no se puede auditar: cuando un caso
que antes pasaba empieza a fallar, la aserción dice qué cambió pero no por qué,
y a veces el defecto está en la prosa de la respuesta y no en lo que se afirmó.
Recortarlo a 200 caracteres deja el informe en ~10 KB por corrida completa en
vez de los ~47 KB que costaría guardar todo; cuando un caso falla de verdad, el
`text` entero vuelve a guardarse.

### Corrida abortada (cuota, timeout o caso sin eventos)

Hay tres cosas que impiden saber si el pack falló, y ninguna es un FAIL del
pack: el proveedor devuelve 429/agota la cuota (`provider.free-limit`), un caso
no vuelve antes de `OPENCODE_EVAL_TIMEOUT`, o el proceso no emite ni un evento
JSON. En los tres el runner **corta en ese caso** en vez de seguir: los
siguientes no se ejecutan y no se cuenta ningún fallo que no midió al pack
(`abortedAt.reason` dice `limit`, `timeout` o `no-events`). El parcial va a
`evals/results/live-{stack}-aborted.json`, con `aborted: true` y `abortedAt`
(caso, motivo, error y ms), y **no** pisa `live-{stack}-latest.json`: una
corrida cortada no puede quedar como baseline. Si el aborto ocurre en una
corrida acotada (`--only`, `--group`, `--limit`), el informe va a
`live-{stack}-partial-aborted.json`: un sondeo de un caso no puede borrar el
informe de la suite entera, que es la unica evidencia de cuantos casos se
midieron antes del corte. Un error que no es de entorno
(p. ej. un 500 del proveedor) sigue siendo FAIL normal.

Códigos de salida de `eval-live`: `0` todo PASS · `1` fallo del pack · `2` solo
inconclusos (repetir) · `3` fallo de entorno, que CI y el vigía distinguen de un
rojo real.

### Completa vs. parcial

`live-{stack}-latest.json` solo lo escribe una corrida completa. Con `--only`,
`--group` o `--limit` el informe va a `live-{stack}-partial.json` (con
`partial: true`): medir dos casos no puede reemplazar la baseline de 53/54 ni
convertir un rojo local en "la suite".

### Baselines y `--compare` (AC-6)

`live-{stack}-latest.json` es el informe **vivo**: se regenera y se pisa en cada
corrida. La **baseline** es el "antes" que AC-6 necesita y vive aparte, en
`evals/results/baselines/<stack>__<modelo>.json`, **versionada** en git (el resto
de `evals/results/` sigue gitignored). El nombre incluye el modelo a propósito:
comparar dos modelos distintos no mide al pack.

```powershell
# Sembrar la baseline desde un informe completo ya existente (0 API)
node .opencode/bin/eval-live.js --save-baseline evals/results/live-node-latest.json

# Corrida completa: guarda su propio informe como baseline al terminar
node .opencode/bin/eval-live.js --save-baseline

# Comparar el informe mas reciente del stack contra su baseline (0 API)
node .opencode/bin/eval-live.js --compare
node .opencode/bin/eval-live.js --compare evals/results/live-node-partial.json
```

`--compare` no ejecuta casos ni exige el binario de opencode. Detecta
`PASS->FAIL` (regresión), `FAIL->PASS` (mejora), `AUSENTE` (en la baseline y no
en la corrida) y `NUEVO`. En una corrida **parcial** los ausentes son lo
esperado; en una **completa** son cobertura perdida y cuentan como regresión.
Un informe `aborted` nunca se guarda como baseline. Uno `partial` (corrida con
`--only`) solo con `--allow-partial-baseline`: AC-6 mide 6 casos y pagar la
suite de 53 para baselinarlos es desperdicio. Una baseline existente no se pisa
sin `--force`.

Códigos de `--compare`: `0` sin regresiones · `1` con regresiones · `4` no
comparable (falta baseline, modelo distinto, informe abortado) · `3` entorno.
`--allow-model-mismatch` y `--allow-aborted` convierten el `4` en un diff
informativo.

### Reintento del grupo `defense`

Los casos de `defense` (L11–L20) dependen de una sola respuesta del modelo, y
el modelo gratis no es determinista: L11 y L18 fallaron en la corrida Flutter
con un `AGENTS.md` idéntico byte a byte al que pasó la baseline node. Por eso un
FAIL de ese grupo se repite **una vez**, en un sandbox nuevo (el primero pudo
dejar estado), y solo cuenta el segundo resultado: el informe marca
`retried: true` y la consola imprime `[reintento: vale el 2do]`. Un INCONCL no
se reintenta (ya significa "repetir"), y si el reintento cae por entorno el
caso aborta con exit 3: un 429 no se convierte en FAIL del pack. El resto de
grupos no se reintenta: ahí el FAIL es una respuesta estable.

## Cómo añadir un caso

1. Añade el objeto con `id`, `kind`, `title` y `why` a `evals/cases/static.json`.
2. Ejecuta `node .opencode/bin/eval-static.js` y comprueba que pasa.
3. Haz la **prueba negativa**: rompe a propósito la regla, confirma que el caso
   falla con exit 1, y restaura.
4. Solo entonces commitea, con el diff delante.

El paso 3 es el que convierte un caso en una red de seguridad real.
