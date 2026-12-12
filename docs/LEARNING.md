# LEARNING — open (opencode pack)

Aprendizajes acumulados del proyecto. `/session-end` lo actualiza vía `project-learning`.

## Arquitectura y decisiones

- **Router en 2 artefactos**: `router/SKILL.md` es lo único que se paga en cada despacho (tabla compacta); `router-detail/SKILL.md` es on-demand. Presupuestos: E12 ≤10.000 B y E13 ≤6.000 B. No volver a meter prosa en el router.
- **Métrica separada**: `info.router` = solo despacho; `info.router.onDemand` = `/route` + `manual/ROUTE.md`. Mezclarlas infla el número que importa.
- **Baseline de `measure-tokens` congelada**: reescribirla hace la meta auto-cumplible.
- **Boot vs despacho**: el boot (30 %) no es la métrica de trabajo; el coste real es `alwaysOnTokens + routerTokens`.

## Trampas del tooling

- `project-init.js --refresh` tenía 5 defectos, corregidos el 2026-12-04: (1) la regex de secciones manuales exigía `\n` y los ficheros son CRLF → usar `\r?\n`; (2) el estado se calculaba sobre el fichero viejo; (3) las secciones manuales fuera de la plantilla se borraban; (4) los overrides no reemitían su marcador; (5) `Description`/`Entry Points`/Stack del pack y los conteos se degradaban. Ahora es idempotente: dos `--refresh` dan el mismo byte.
- `new Date('YYYY-MM-DD')` es **UTC medianoche**: al oeste de UTC un fichero recién escrito parece de ayer. Parsear la fecha como local.
- Al generar Markdown desde una plantilla CRLF, normalizar el EOL al final o el diff mezcla `\n` y `\r\n`.
- Un fix sin test de regresión vuelve. Para bugs de «preservación» la prueba barata es un fixture temporal con el formato real (aquí CRLF) y dos pasadas exigiendo bytes idénticos; y **validar el test contra el código viejo** (`git show HEAD:…`): si también pasa, no prueba nada.
- Una baseline que se pisa en cada corrida no es una baseline. Separa **informe vivo** (desechable) de **baseline** (versionada, por `(stack, modelo)`) o AC-6 no se puede cerrar: el acto de medir destruye el «antes».
- Antes de inventar un exit code nuevo, mira los que ya usa el script: `eval-live` ya tenía `2` = solo inconclusos, así que «no comparable» tuvo que ser `4`.
- La cuota gratis es **por modelo**, no por cuenta: `mimo` aguantó ~50 casos y `deepseek` ~7. Y un 429 en el caso 1 cuesta 0, así que **no gastes una sonda**: lanza los casos reales; si no hay cuota, aborta en el primero.
- Una baseline solo es «antes» si su `ranAt` es **anterior al commit del cambio**. Comprobarlo (`git log` vs `ranAt`) antes de confiar en ella: una baseline posterior mide el «después» contra sí mismo.
- `counts.js --check` imprime cientos de líneas `ok`; lo que importa es el exit code.
- PowerShell 5.1 muestra mojibake al leer UTF-8: es **display**, no el archivo. `lint-docs` R7 es la fuente de verdad.
- Las junctions legacy `.opencode/agent` y `.opencode/skill` **no se crean** desde OpenCode 1.14: `smoke-test` falla si existen. Un clon limpio está en el estado correcto y ninguna herramienta debe recrearlas.
- Un test que replica las regexes del código no prueba el código: importa el artefacto real. Node ≥22.18 importa `.ts` sin flags (type stripping) y un stub de `@opencode/plugin` basta para ejecutar el hook sin opencode ni API.
- El instalador copia `.opencode/` entero: todo script que dependa de `evals/` (no instalado) o del router sin podar es deuda. Podarlo con lista explícita y control negativo en `installer-test`; `smoke-test` exige `.opencode/CHANGELOG.md`, así que no se poda sin cambiar ese contrato.
- **Un gate que mide bytes crudos del checkout miente** (2026-12-12): `verify-lockfile`, los índices y el techo de `router-detail` contaban el CRLF local; CI comprueba un clon LF y los cuatro runs salían rojos con la batería local verde. Regla: hashear/medir contenido canónico (LF, binarios intactos) y probarlo en un `git worktree add --detach` (LF), que es lo que ve CI. Reproducir el fallo con el artefacto viejo (`git show HEAD:…`) y cerrar con el nuevo; si el control pasa con ambos, no prueba nada.

## Verificación

- Orden de la batería: lint-docs → counts → wiring → frontmatter → smoke → installer → eval-static → battery-meta → eval-live-lint → measure-tokens.
- Los gates del SDD devuelven exit code; no basta con "parece que pasó".
- `battery-meta-test` prueba los gates **al revés** (mutación → FAIL). Un gate sin control negativo es un gate sin probar.

## Convenciones

- Docs de proyecto solo en `docs/`; el pack en `.opencode/` + `.agents/skills/`.
- Nombres de carpeta en plural; skills en `.agents/skills/<name>/SKILL.md`.
- Commits convencionales; nunca `git add -A` (hay scratch y junctions).
