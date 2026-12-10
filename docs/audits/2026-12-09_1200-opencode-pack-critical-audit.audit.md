# Auditoría crítica — pack opencode (`D:\open`)

> Fecha: 2026-12-09 · Alcance: configuración, agentes, commands, skills, CLIs, MCP y docs.
> Exclusiones aplicadas: `node_modules`, `.git`, `dist`, `build`, `.cache`, `coverage`, `__pycache__`, `*.lock`.
> Repo: 351 ficheros / 2,44 MB (332 trackeados). 90 agents · 75 commands · 61 skills · 26 CLIs · 1 plugin local · 1 MCP activo.

## 1. Resumen ejecutivo

El pack es un producto maduro, no una colección de prompts. Tiene gates propios que se prueban a sí mismos
(`battery-meta-test` inyecta un defecto por verificador y exige exit 1), CI en Windows y Linux, paridad entre
los dos instaladores y un presupuesto de tokens medido con baseline congelada. Eso es muy por encima de la media.

Los problemas reales no son de corrección sino de **coste por llamada**, **duplicación de superficies** y
**deuda documental**: 7.494 tokens siempre encendidos, 1.871 por despacho, tres pares de artefactos que hacen
lo mismo y documentación que ya no coincide con el árbol (Node 18 vs 20, HEAD, recuentos).

Veredicto: **8,2 / 10**. Mantener y optimizar; no reemplazar.

## 2. Diagnóstico por criterio

| # | Criterio | Puntaje | Evidencia |
|---|---|---:|---|
| 1 | Integridad y salud | 9,0 | 544 comprobaciones de frontmatter OK, wiring 8/8, lockfile limpio, 28/28 JS con sintaxis válida, 0 enlaces rotos en los 18 links de docs revisados, CI con control negativo |
| 2 | Higiene y limpieza | 7,0 | 3 pares duplicados, `PENDIENTES.md` vacío, notas locales en la raíz, logs de eval abortados, changelog y bin de desarrollo copiados a cada proyecto |
| 3 | Optimización de tokens | 7,0 | Boot 7.494 tok; despacho 1.871 tok (router) + 1.470 (detalle); 36/61 descripciones de skill >200 chars; ahorro medido de 51 % frente a la baseline |
| 4 | Potencia y cobertura | 9,5 | Ciclo SDD completo con gates, 90 roles, 11 stacks, 9 perfiles de instalación, evals estáticas y vivas, paridad de instaladores |
| 5 | DX y configuración | 8,5 | Instalación en un comando, `--dry-run`, `--profile`, `--check`, manual de 8 documentos; penaliza el drift de versiones y el peso copiado |
| 6 | Seguridad | 8,0 | `scan-secrets` limpio (332 ficheros), MCP fijados por versión y opt-in, reglas para `rm -rf`, `DROP`, `git push --force`; falla el bloqueador de secretos en Windows |

**Promedio: 8,17 / 10.**

## 3. Presupuesto de tokens (medido, no estimado)

| Capa | Cuándo se paga | Bytes | Tokens |
|---|---|---:|---:|
| `AGENTS.md` | cada turno | 4.183 | ~1.046 |
| 61 descripciones de skill | cada turno | 15.188 | ~3.797 |
| 90 descripciones de agent | cada turno | 9.002 | ~2.251 |
| MCP context7 | cada turno | — | ~400 |
| **Boot total** | **cada turno** | — | **~7.494** |
| `router/SKILL.md` | cada despacho | 7.482 | ~1.871 |
| `router-detail/SKILL.md` | despacho con detalle | 5.870 | ~1.470 |
| Cuerpo de subagente (media) | por subagente | ~6.400 | ~1.700 |
| Cuerpo de subagente (máx: `code-reviewer`) | por subagente | 15.400 | ~4.200 |

Consecuencia práctica: un `/flow-feature` con cinco subagentes gasta **~3.300 tokens de router + ~8.500 de
prompts de subagente** antes de tocar código, sobre los 7.494 de boot. En un modelo de 32k de contexto eso es
inviable; en 128k+ es aceptable. El pack está calibrado para contexto grande.

Ahorro inmediato y seguro: limitar cada descripción de skill a 180 caracteres. Hoy 36 de 61 superan 200 y el
total baja de 15.188 a 10.135 bytes, es decir **~1.365 tokens menos en cada llamada** sin perder un solo skill.

## 4. Hallazgos críticos

### 4.1 Bug real: el bloqueador de secretos no bloquea en Windows

`.opencode/plugins/hookify.ts` usa patrones anclados a `/` (`(^|\/)\.env$`, `id_rsa`, `*.key`). En win32 el
`filePath` llega con `\`. Comprobado con los mismos regex: `D:\open\.env`, `D:\open\server.key` y
`C:\Users\me\.ssh\id_rsa` devuelven *pass-through*. El hook se anuncia como estricto y en la plataforma del
mantenedor es un no-op. Arreglo: normalizar con `filePath.replace(/\\/g, "/")` antes de matchear, o usar `[\\/]`.

### 4.2 Duplicación de superficies (paga tokens y mantenimiento)

| Par | Tamaño | Por qué sobra |
|---|---:|---|
| `code-reviewer.md` (6 modos) + `code-quality-analyzer.md` (5 modos) | 25 KB | Los 5 modos son idénticos (`comments`, `tests`, `silent-failures`, `types`, `simplify`); 52 % de vocabulario compartido |
| `manual-writer.md` + `user-manual-generator/SKILL.md` | 13 KB | Generan la misma plantilla de manual con las mismas 10 secciones |
| `docs-lookup.md` + `documentation-lookup/SKILL.md` + MCP context7 | 9 KB | Tres formas de hacer la misma consulta; el agente no aporta tools ni permisos propios |

### 4.3 Deuda documental verificada

| Fichero | Afirma | Realidad |
|---|---|---|
| `README.md:237` y `docs/PROJECT.md:42` | Node.js **18+** | `.opencode/package.json` exige **>=20**; CI usa 24. Node 18 está EOL |
| `docs/sessions/LATEST.md` | HEAD `e6628b2`, cambios sin commitear, 289 md, 546 frontmatter | HEAD `25cda3e`, árbol limpio, 278 md, 544 frontmatter |
| `docs/PROJECT.md:20` | `fresh (today)`, refresh 2026-12-04, stale a 3 días | Hoy es 2026-12-09: 5 días, ya caducado; incumple la conducta 9 del propio pack |
| `ANALISIS-ECC.md` | «fuera del repo», 224 md | Está en la raíz de `D:\open`; el árbol tiene 278 md |
| `docs/LEARNING.md:24` | `.opencode/agent` y `.opencode/skill` son junctions necesarias | `.gitignore:41` dice que ya no se crean; smoke-test pasa 35/35 sin ellas |

### 4.4 Peso que viaja a cada proyecto

`init-opencode.js:793` copia `.opencode/` entero. De los 424 KB de `bin/`, **no todos son prescindibles**: `smoke-test.js`
exige `bin >= 2` y ejecuta `instinct.js` y `context.js`; `installer-test.js` invoca `counts.js`, `smoke-test.js`,
`validate-frontmatter.js`, `verify-lockfile.js` y los dos `scaffold-*` dentro del árbol instalado; 18 scripts aparecen
referenciados desde commands, manual o skills. El conjunto realmente eliminable sin tocar tests es de 8 ficheros
(~148 KB): `battery-meta-test`, `build-router-rows`, `eval-live`, `eval-live-lint`, `installer-parity`,
`installer-test.js`, `installer-test.ps1`, `measure-tokens`. Más `CHANGELOG.md` (78 KB) y `logs/` (1 KB) suman
~230 KB, no 520 KB.

### 4.5 Basura local (ignorada por git, pero presente)

- `PENDIENTES.md` — 0 bytes.
- `ANALISIS-ECC.md` — 12,8 KB de notas en la raíz, con cifras obsoletas.
- `evals/results/live-flutter-*`, `live-node-*`, `*-aborted*`, `*.log` — ~40 KB de corridas abortadas.
- `.opencode/logs/destructive.log` — conserva un comando de una sesión anterior.

### 4.6 Seis copias del mismo mapa de despacho

`router` 7,5 KB + `router-detail` 5,9 KB + `commands/route.md` 12,6 KB + `AGENTS_INDEX.md` 14,7 KB +
`manual/ROUTE.md` 9,5 KB + `skills/INDEX.md` 14,2 KB = **~64 KB** solapados. Solo los dos primeros cuestan
tokens, pero los seis se desincronizan a la vez; ya hay drift de recuentos en `LATEST.md`.

### 4.7 Matriz de regresión de los arreglos (simulada en copia temporal)

Copia limpia de `D:\open` (sin `.git` ni `node_modules`), baseline verde: frontmatter 544, wiring 8/8,
lockfile clean, counts 0, eval-static 28/28, smoke PASS, lint-docs 279/0.

| Cambio aplicado | Gates tras el cambio | Veredicto |
|---|---|---|
| Borrar `docs-lookup`, `manual-writer`, `code-quality-analyzer` + `verify-lockfile --fix` + `counts --update <4 ficheros>` | frontmatter, wiring, lock, counts, eval-static 28/28, smoke y lint en verde (87 agents) | Los gates **no** se rompen |
| Referencias tras ese borrado | `router/SKILL.md`, `manual/ROUTE.md`, `AGENTS_INDEX.md` y `evals/cases/router-rows.json` siguen apuntando a los agentes borrados | **Ningún gate falla**: E12 solo valida cobertura de skills y E5 solo alcanzabilidad. Roto en runtime, invisible en CI |
| Tope de 180 chars en descripciones | 44 descripciones cambiadas, 5.341 B (~1.444 tok) menos; gates verdes tras `--fix` | Seguro para CI, **peligroso como truncado ciego**: corta la cláusula de disparo. Hay que reescribir |
| Fix de `hookify.ts` a `[\\/]` | Ningún gate carga el plugin | Aislado; probado con 14/15 rutas win32 y posix. Efecto colateral: bloquea `id_rsa.pub` (añadir `.pub` a la allowlist) |

Dos trampas operativas detectadas en la simulación:

- `counts.js --update` **sin ficheros no escribe nada y sale con 0**: cae al modo "imprimir bloque". Hay que pasar
  `README.md .opencode/README.md .opencode/manual/README.md .agents/skills/INDEX.md`. Un `exit 0` silencioso es
  exactamente el falso verde que el propio repo dice perseguir.
- `verify-lockfile` no usa `--update`, usa `--fix` (lo sugiere su propio mensaje de error, pero no la cabecera de uso).
  Aparte: el fichero contiene dos bytes NUL literales (`h.update('\u0000')` escrito como carácter, no como escape),
  y eso hace que `rg` y el lector de ficheros lo traten como binario.

## 5. Lo que está bien (y no hay que tocar)

- **Gates que se prueban**: `battery-meta-test` muta un defecto por verificador y exige que falle. Es la
  diferencia entre un gate y un adorno.
- **Instalador con perfiles** (`core|web|backend|mobile|devops|data|network|oss|full`) y poda de comandos
  huérfanos cuando se poda un agente.
- **MCP disciplinado**: context7 activo por defecto (sin credenciales), playwright movido a opt-in, 15 MCP
  opcionales fijados por versión. Los que piden credenciales nunca se encienden solos.
- **`hookify`**: scrub de secretos autocontenido en el log y migración V1→V2 documentada en el propio fichero.
- **Cero dependencias**: 26 CLIs con stdlib de Node; nada que auditar en `node_modules`.

## 6. Plan de acción priorizado

| Prioridad | Acción | Ganancia |
|---|---|---|
| P0 | Normalizar separadores en `hookify.ts` (`[\\/]`) y añadir un test de ruta win32 | Cierra un bypass de seguridad |
| P1 | Fusionar `code-quality-analyzer` dentro de `code-reviewer` y borrar `manual-writer` o el skill homónimo | ~25 KB menos y ~5.800 tok menos cada vez que se invocan (no en boot) |
| P1 | Limitar descripción de skill a 180 chars en `validate-frontmatter.js` (hoy permite 1.024) y recortar las 36 largas | ~1.365 tok por llamada |
| P2 | Eliminar `docs-lookup` (context7 + skill ya lo cubren) | Un catálogo menos, cero pérdida |
| P2 | Excluir 8 scripts dev-only, `CHANGELOG.md` y `logs/` (no el `bin/` completo: `smoke-test` e `installer-test` los ejecutan) | ~230 KB menos por proyecto |
| P3 | Regenerar `LATEST.md` y `PROJECT.md`; unificar Node 20 en README, PROJECT y engines | Elimina drift que ya causó un incidente |
| P3 | Borrar `PENDIENTES.md`, mover `ANALISIS-ECC.md` fuera del árbol y limpiar `evals/results/` | Higiene |

## 7. Sobre MCP concretos

- **context7**: correcto dejarlo activo. Dos tools, sin credenciales, valor inmediato.
- **rea**: está activo solo en esta máquina vía `.agents/mcp.json` (gitignored) con **207 tools**. No debe
  promoverse a la config del pack; actívalo por proyecto cuando toque reversing.
- **playwright**: bien como opt-in. Es el MCP que más pesa y solo sirve en repos con E2E.

## 8. Veredicto

No cambies de pack: cambia tres cosas dentro del pack. Arregla el bloqueador de secretos en Windows, elimina
los tres pares duplicados y pon techo a las descripciones. Con eso el boot baja de ~7.500 a ~5.800 tokens, el
catálogo queda más legible y no se pierde ninguna capacidad real. El resto —gates, instalador, perfiles,
evals— ya está por encima de lo que se suele encontrar y no merece que lo toques.

## 9. Remediación aplicada (2026-12-09)

El routing no se arregla editando cinco ficheros a mano: se arregla con un contrato ejecutable. Aplicado y
verificado en el árbol de trabajo (sin commit):

| Cambio | Qué resuelve |
|---|---|
| `bin/route-check.js` (nuevo, C1–C8) | Valida que cada destino de `router`, `/route`, `ROUTE.md`, `COMMANDS.md`, frontmatter y las dos tablas de índice resuelve a un agente, skill, comando o builtin; y que `AGENTS_INDEX`/`skills/INDEX`/`router-rows.json` no están stale. |
| `bin/sync-surfaces.js` (nuevo, `--check`) | Un comando para regenerar en orden índice de agentes → índice de skills → snapshot del router → bloques de counts → lock, y otro para verificar todo en CI. Elimina la clase de error "borré un agente y olvidé una superficie". |
| `build-agents-index.js --check` / `build-skills-index.js --check` | Los índices derivados ahora se pueden verificar sin escribirlos. |
| `counts.js --update` sin ficheros | Antes imprimía el bloque y salía 0 sin escribir nada (falso verde). Ahora descubre los ficheros con marcadores, y falla si no hay ninguno. |
| CI: `sync-surfaces.js --check` en Windows y Linux | El contrato de routing pasa a ser un gate de CI, no una revisión manual. |
| Borrados `docs-lookup`, `manual-writer`, `code-quality-analyzer` | Duplicados exactos. `code-reviewer` ya implementa los 5 modos; `user-manual-generator` y `documentation-lookup` cubren las otras dos capacidades. Router, `/route`, `ROUTE.md` y `router-rows.json` re-apuntados; lock e índices regenerados (87 agentes). |
| `hookify.ts`: normaliza `\` → `/` + `.pub` en allowlist | El `SecretBlocker` dejaba de bloquear en win32. Probado con 17 rutas: `.env`, `.key`, `.pem`, `id_rsa`, `credentials`, `.kube/config` bloquean; `.env.example`, `id_rsa.pub`, `src/app.ts` pasan. |
| `battery-meta-test`: sin junctions + fixture aislado + caso nuevo | El meta-test recreaba `.opencode/agent|skill` mientras `smoke-test` exige que estén ausentes (control rojo preexistente). Además, un informe local `live-node-aborted.json` más reciente desplazaba al fixture de `--compare` (fallo de aislamiento). Añadido control negativo para `sync-surfaces`. |
| Docs puntuales | `README` y `PROJECT.md` a Node ≥20 (coherente con `engines` y CI 24), `PROJECT.md` refrescado (87/75/61/28, fecha 2026-12-09), `LEARNING.md` corregido sobre junctions, pipe sin escapar de `COMMANDS.md` arreglado. |

Verificación final en el árbol real:

```
route-check        C1–C8 OK (171+123+43+150 destinos)
sync-surfaces      ALL SURFACES CONSISTENT
validate-frontmatter  PASSED
wiring-test        WIRING OK
eval-static        28/28
smoke-test         PASSED
lint-docs          276 md, R1–R7 = 0
scan-secrets       CLEAN (332)
installer-test     51 PASS / 0 FAIL
battery-meta-test  PASSED (incluye el control del gate nuevo)
```

Pendiente de la lista original: nada. Las descripciones se reescribieron sin truncar (`4edf772`), la basura
del árbol salió y el payload del instalador quedó podado (sección 10). El último hueco —un test del plugin que
no fuera una copia de sus regexes— se cerró con el gate de la sección 11.

## 10. Payload del instalador (2026-12-09)

`init-opencode.js` copiaba `.opencode/` entero, incluidos los scripts que solo verifican el pack maestro. En
una instalación no sirven: no se copia `evals/` y la poda por stack invalida el router completo. Ahora se
eliminan tras la fase 2 (`DEV_ONLY_BIN`, 12 ficheros, **195 KB**), con guard para no tocar el pack cuando el
destino es él mismo.

| Se poda | Por qué |
|---|---|
| `installer-test.js`, `installer-test.ps1`, `installer-parity.js` | prueban el instalador, no el proyecto |
| `battery-meta-test.js` | prueba que los gates fallan cuando deben |
| `hookify-test.js` | gate del plugin del pack (importa `.ts`; requiere Node >=22.18) |
| `eval-static.js`, `eval-live.js`, `eval-live-lint.js`, `build-router-rows.js` | necesitan `evals/` (no instalado) y el router sin podar |
| `measure-tokens.js` | presupuesto de tokens del pack maestro |
| `route-check.js`, `sync-surfaces.js` | gates de CI del pack; la instalación poda superficies de forma asimétrica |

`installer-test` T1 comprueba el resultado con un control negativo: si los scripts vuelven a copiarse, falla.
`/harness-audit` marca `eval-static` como `N/A` en proyectos instalados en vez de reportar un FAIL imposible.
Se conserva `.opencode/CHANGELOG.md` (78 KB): `smoke-test` lo exige en la instalación y documenta la versión
del pack que recibió el proyecto.

## 11. Gate de `hookify` (2026-12-09)

El fix del `SecretBlocker` en win32 estaba verificado con una réplica de `isSecretPath`, no con el plugin. Una
réplica puede quedar verde mientras el `.ts` real diverge — el mismo patrón que este repo rechaza en los demás
gates. `bin/hookify-test.js` importa **el archivo real**: copia `hookify.ts` a un harness temporal, le inyecta
un stub de `@opencode/plugin`, registra `execute.before` con un ctx falso y dispara eventos.

- **SecretBlocker** (27 comprobaciones en total): bloquea `.env`/`.env.local` de win32, `id_ed25519`, `.aws/credentials`, `.pem`, `.key`, `secrets/`, `.kube/config` y gcloud ADC; permite `.env.example`, `.env.sample`, `id_rsa.pub`, `src/app.ts`, `secrets.txt` y herramientas de solo lectura.
- **DestructiveWarner**: etiqueta correcta, log bajo `ctx.location.directory`, redacción de `Bearer` y contraseñas de DSN, truncado a 500 caracteres, silencio para `rm -rf ./build` y fail-open si el log no se puede escribir.
- **Control negativo**: `battery-meta-test` elimina la normalización `\` → `/` del plugin y exige que el gate falle nombrando `block win32 .env`.

Requiere Node >=22.18 (type stripping para importar `.ts`); la CI usa Node 24 y lo ejecuta en Windows y Linux.
El plugin no se modifica y el gate no se copia a los proyectos (`DEV_ONLY_BIN`).


