# Agentes

**Pack portátil de opencode** — un equipo completo de agents, commands y skills que convierte a opencode en un flujo de desarrollo guiado por especificación y verificado en cada paso.

No es una aplicación: es configuración + prompts + herramientas que se copian a cualquier proyecto. Los CLIs usan solo el stdlib de Node (cero dependencias).

Sobre el ecosistema de desarrollo de software con IA, este pack no aplica una práctica sino **cuatro**:

| Práctica | Cómo está cubierta |
|---|---|
| **Spec-driven** | especificar antes de construir y demostrar al cerrar — el ciclo entero en orden de gates: `/prd` → `/threat-model` → `/spec-lint` → `/plan` → `/tasks` → `/verify` → `/audit-report` → `/trace` → `/definition-of-done` |
| **Context engineering** | los skills se cargan solo cuando hacen falta; `AGENTS.md` no se llena de todo |
| **Verification gate** | `/verify` ejecuta tests y builds reales; `/definition-of-done` solo cierra con evidencia |
| **Eval-driven** | un dataset de invariantes y un gate en CI que no deja pasar un cambio que las rompa |

<!-- COUNTS-START -->
## Counts

> Auto-managed by `.opencode/bin/counts.js`. Do not edit by hand.
> Regenerate: `node .opencode/bin/counts.js --update <files...>`

- **87** agents (.opencode/agents)
- **75** commands (.opencode/commands)
- **61** skills (.agents/skills)
- **30** native CLIs (.opencode/bin)
- **0** npm plugins + **1** local plugin(s)
- **1** active MCP + **15** optional MCP(s)
<!-- COUNTS-END -->

## Qué hace

Especificar antes de construir, y demostrar con evidencia que lo construido cumple.

| Componente | Función |
|---|---|
| **Agents** | *Quién* hace el trabajo: roles especializados (`code-reviewer`, `security-reviewer`, `build-error-resolver`, `tdd-guide`, revisores por lenguaje...). Cada uno con descripción, modo y permisos propios. |
| **Commands** | *Qué escribes tú*: `/prd`, `/threat-model`, `/spec-lint`, `/plan`, `/tasks`, `/verify`... El `AGENTS.md` global obliga a pasos verificables. |
| **Skills** | *Conocimiento que se carga solo cuando hace falta* — patrones, checklists, marcos. No ocupan contexto permanente. |
| **CLIs** | *La máquina que valida*: frontmatter, prosa, cableado, smoke-test, conteos, instalador, presupuesto de tokens y las invariantes de comportamiento. |
| **MCP / LSP / plugins** | Se eligen **por proyecto**: `context7` siempre, `playwright` si el repo tiene E2E, LSP con los builtins de OpenCode 2 más el override del lenguaje detectado, y el plugin local `hookify.ts`. Los MCP que piden credenciales se **recomiendan**, nunca se encienden solos. |

La lista completa de los **75 comandos**, agrupados por intención, está en [`.opencode/manual/COMMANDS.md`](.opencode/manual/COMMANDS.md); el mapa de los **87 agents** por intención, en [`.opencode/manual/ROUTE.md`](.opencode/manual/ROUTE.md).

## Cómo empezar

Todo empieza por una de estas dos preguntas.

### No sé qué hacer

| Qué escribes | Qué pasa |
|---|---|
| `/route "lo que quiero, en lenguaje normal"` | te da 1 recomendación + 2 alternativas + el comando exacto para copiar |
| `/start-here` | 5 flujos típicos (construir, arreglar, revisar, refactorizar, salud) con un ejemplo cada uno |
| `/list-agents` o `/list-skills` | inventario completo para hojear |

> **`/route` es read-only**: recomienda, no conduce. **No ejecuta nada** — te dice qué escribir y lo lanzas tú.

```text
/route "añadir módulo de pagos con Stripe"

→ Recommended: /flow-feature
  Why: feature nueva
  Run: /flow-feature "añadir módulo de pagos con Stripe"

(y tú copias y ejecutas ese Run)
```

### Sí sé qué hacer

| La tarea es | Escribe |
|---|---|
| una feature nueva | `/flow-feature "…"` — encadena todo |
| un bug con reproducción | `/flow-bugfix "pasos para reproducir"` |
| un refactor | `/flow-refactor "…"` |
| seguridad | `/flow-security` |
| una revisión de código | `/code-review` |
| algo pequeño | `/quick-prd "…"` |
| el ciclo entero, con varios agents | `/orchestrate "…"` |
| una pregunta normal | **no escribas nada** — se responde directo |

Los cuatro `/flow-*` y `/orchestrate` **sí encadenan**. La conducta 8 del paquete lo dice claro: **cero sub-agentes por defecto**, solo se encadena cuando la tarea lo merece.

### Proyecto nuevo

```powershell
# 1. instala el pack en la carpeta del proyecto
node init-opencode.js --project-path "C:\mi-proyecto"

# 2. arranca
cd C:\mi-proyecto
opencode .

# 3. crea el contexto del proyecto (conducta 9)
/project-init

# 4. empieza
/flow-feature "…"
```

### Proyecto existente

```powershell
# 1. instala o actualiza (idempotente: no pisa nada)
node init-opencode.js --project-path "C:\mi-proyecto"

# 2. arranca
cd C:\mi-proyecto
opencode .

# 3. recupera el hilo de la sesión anterior
/session-start

# 4. continúa
/route "…"
```

## El flujo SDD

```text
/prd ──▶ /threat-model ──▶ /spec-lint ──▶ /plan ──▶ /tasks ──▶ implementar
                                                │
   /definition-of-done ◀── /trace ◀── /audit-report ◀── /verify
                                                ▲
                                  /change-request  (cambio de alcance)
```

1. **`/prd`** — requerimiento con criterios de aceptación.
2. **`/threat-model`** — STRIDE sobre el DFD del diseño: amenazas ranqueadas, mitigación y su verificación, y los AC de seguridad de vuelta al PRD.
3. **`/spec-lint`** — puntúa la especificación de 0 a 100. Si es débil, no pasa.
4. **`/plan`** — diseño técnico, fases y reversibilidad.
5. **`/tasks`** — desglose atado uno a uno a los criterios de aceptación.
6. **Implementar** — con `tdd-guide`, `code-reviewer` y `security-reviewer`.
7. **`/verify`** — ejecuta pruebas, linters y builds reales.
8. **`/audit-report` → `/trace`** — evidencia: qué criterio cubre qué tarea y qué test.
9. **`/definition-of-done`** — cierre formal.
10. **`/change-request`** — cualquier cambio de alcance vuelve a pasar por la especificación.

**Todo el ciclo de una vez**: `/orchestrate` encadena el flujo multi-agente completo y arranca en la Fase 0 invocando solo al `prd-agent`, para que la especificación no se pueda saltar ni a mano.

**Flujos pre-armados**: `/flow-feature`, `/flow-bugfix`, `/flow-refactor` y `/flow-security` montan los recorridos habituales. Si el final es publicar, `/opensource-pipeline` hace lo suyo.

Complementos: `/spec-to-tests` (tests desde la especificación), `/quick-prd` (cambios pequeños), `pack-reference` (skill con el manual completo).

### Quién manda

Hay tres capas, y manda una distinta de lo que suena:

| Capa | Papel |
|---|---|
| **`AGENTS.md`** | la ley: se carga **siempre** y tiene las 9 conductas obligatorias (no opt-in) |
| **`router` skill** | decide qué agent o skill encaja — se carga **bajo demanda** |
| **`/orchestrate`** | el conductor del ciclo multi-agente, **no** el jefe. Para tareas simples manda la conducta 8 y respondes directo |

## El pack se adapta a tu proyecto

SDD es un **estándar**, no una plantilla con el mismo equipo para todos: el proceso es idéntico en cualquier proyecto, y **qué se instala se decide mirando el repo**. Lo decide un único motor, [`.opencode/bin/project-profile.js`](.opencode/bin/project-profile.js), que emite un plan —agents, skills, MCP, LSP y plugins— y el instalador se limita a aplicarlo.

El plan se puede ver **sin escribir nada**:

```bash
node init-opencode.js --dry-run --project-path C:\mi-proyecto   # plan completo
node .opencode/bin/project-profile.js C:\mi-proyecto            # solo el perfil
```

**Multi-stack**: un repo Next + FastAPI cuenta como `node+python` y recibe la unión de ambos. Si no reconoce ningún stack, no poda nada por lenguaje (modo conservador, máxima cobertura).

**Siempre entra** — el núcleo spec-driven, que no depende de ningún lenguaje:

`/prd` · `/threat-model` · `/spec-lint` · `/plan` · `/tasks` · `/orchestrate` · `/verify` · `/audit-report` · `/trace` · `/definition-of-done` · `/change-request`

y con ellos los agents de proceso: `prd-agent`, `planner`, `tdd-guide`, `code-reviewer`, `security-reviewer`, `doc-updater`... **Estos nunca se podan**: son los que sostienen las 9 fases de arriba.

**Se adapta** — los reviewers y resolvers atados a un lenguaje:

| Tu proyecto | Entran | Se descartan |
|---|---|---|
| Flutter | `flutter-reviewer`, `dart-build-resolver` | los de Rust, Go, Java, JS/TS... |
| Node / React / Vue | `react-reviewer`, `vue-reviewer`, `typescript-reviewer`... | los de Python, PHP, Swift... |
| Python | `python-reviewer`, `django-build-resolver`, `fastapi-reviewer`... | los de JS/TS, Go, Rust... |
| Go, Rust, Java, Kotlin, C#, C++, PHP, Swift | los de su lenguaje | el resto |

Los skills también se ajustan, pero con criterio conservador: solo los estrictamente JS/TS (`drizzle-patterns`, `turso-libsql`, `clerk-auth`) se descartan fuera de Node. El resto son multi-stack o los usan agents de otros procesos.

### Perfiles de capacidad (opcional)

El catálogo maestro tiene **87 agentes** para cubrir cualquier proyecto. Por defecto (`--profile full`) se mantiene la cobertura completa y solo se poda por stack cuando aplica. Si quieres una instalación más liviana, el perfil poda **solo dominio/nicho** (marketing, GAN, redes, OSS, mobile, etc.) y **nunca** toca el núcleo SDD ni los reviewers/resolvers del stack detectado.

| Perfil | Para qué | Ejemplo |
|---|---|---|
| `full` (default) | cualquier proyecto / máxima cobertura | `node init-opencode.js --project-path .` |
| `core` | mínimo SDD transversal | `node init-opencode.js --project-path . --profile core` |
| `web` | app web / frontend+API | `--stack node --profile web` |
| `backend` | servicios / API | `--stack python --profile backend` |
| `mobile` | app móvil | `--stack flutter --profile mobile` |
| `devops` | infra / CI/CD / K8s | `--profile devops` |
| `data` | DB / ML / data | `--profile data` |
| `network` | redes / homelab | `--profile network` |
| `oss` | mantenimiento open-source | `--profile oss` |

Reglas de seguridad de la poda:
- `--all-agents` = sin filtro de stack ni perfil (catálogo completo).
- Stack desconocido = no se poda por lenguaje.
- Los agentes core de SDD (`/prd`→`/plan`→`/tasks`→`/verify`→`/audit-report`→`/trace`→`/definition-of-done`, security, testing, review, etc.) siempre se conservan.

### Lo que no es un agente también se decide

| Qué | Cómo se decide |
|---|---|
| **MCP** | `context7` siempre (no pide credenciales); `playwright` solo si el repo tiene E2E configurado; los que necesitan token se listan como recomendados (`/setup-mcp <name>`) y **no se encienden solos**, porque arrancarían rotos |
| **LSP** | `lsp: true` (builtins de OpenCode 2) más un override del lenguaje detectado **solo si el binario está en el PATH**; en Windows el comando va envuelto en `cmd /c` |
| **Plugins** | Solo API V2: `hookify.ts` local se auto-carga sin instalar nada. dcp, pty y vibeguard eran V1 — cargaban sin ejecutar — y ya no se instalan |
| **Config** | El instalador **genera** `opencode.json` desde el plan y conserva lo que ya tuvieras: tus claves, tus MCP y tus plugins propios se respetan |

### Nada queda suelto

Descartar un agente puede dejar referencias colgando. El instalador las limpia **en el mismo paso**, no después:

| Riesgo | Qué ocurre |
|---|---|
| Un comando apunta con `agent:` a un agente descartado | Se descarta también el comando |
| El router despacha a un skill que ya no está | Se borra su fila en `router/SKILL.md` |
| El router, `/route`, `/pr-review` o el fallback nombran un agente descartado | Se quita la entrada (fila de tabla o viñeta) que **solo** lo nombra — 80 líneas en una instalación Flutter. Las líneas mixtas se conservan: nombran agentes que sí entraron |
| Un punto de despacho no sabe qué hacer si falta el agente | Cada punto documenta el fallback |

Y no se deja a la buena fe. El `smoke-test` lo comprueba en **cada** instalación con la batería `[Stack filter integrity]`:

- **`no orphan commands`** — el `agent:` de cada comando apunta a un agente instalado.
- **`no dispatch entry names a pruned agent`** — ninguno de los agentes que el perfil descartó aparece en una fila o viñeta de dispatch. Lee la lista que el instalador deja en `.opencode/.pruned-agents`; si el chequeo encuentra una, falla y dice el archivo y la línea.

`installer-test` lo repite además en los escenarios reales de instalación. **Si algo quedara suelto, el test falla** en lugar de dejarlo pasar.

## Instalación

### Requisitos

- **Git** para clonar el repositorio
- **Node.js 20 o superior** en el `PATH` — es el **único** requisito

**No hace falta Windows ni PowerShell.** El instalador corre en Windows, Linux y macOS. El `.ps1` clásico se conserva como alternativa para quien prefiera esa vía en Windows.

### Paso 1 — Clona

```bash
git clone https://github.com/miguelalbisortiz/agentes.git
cd agentes
```

### Paso 2 — Instala en tu proyecto

Linux y macOS:

```bash
node init-opencode.js --project-path /ruta/a/mi-proyecto
```

Windows:

```powershell
node init-opencode.js --project-path "C:\mi-proyecto"
```

O en el directorio actual, sin indicar ruta:

```bash
node init-opencode.js
```

**Alternativa en Windows** — el instalador original de PowerShell:

```powershell
.\init-opencode.ps1 -ProjectPath "C:\mi-proyecto"
```

Si Windows bloquea el script por política de ejecución:

```powershell
powershell -ExecutionPolicy Bypass -File init-opencode.ps1 -ProjectPath "C:\mi-proyecto"
```

> **Los dos producen exactamente el mismo árbol.** La CI lo comprueba instalando el mismo perfil con cada uno (Flutter, Node y un proyecto que ya trae su `opencode.json` en forma V1 y V2, docs incluidos) y comparando los árboles completos: mismas rutas, mismos enlaces y 0 diferencias de contenido. Todo se compara byte a byte salvo `opencode.json`, que se compara como JSON porque cada runtime lo formatea distinto (2 espacios y LF en Node, 4 y CRLF en `ConvertTo-Json`); el contenido también tiene que coincidir y el archivo no puede llevar BOM.

El instalador **no pregunta nada**: se lanza y corre solo hasta el final.

### Qué hace el instalador

Antes de copiar nada **detecta los stacks** del proyecto mirando sus ficheros de configuración (`pubspec.yaml` → flutter, `package.json` → node, `pyproject.toml` → python, `Cargo.toml` → rust, `go.mod` → go...) y aplica un filtro seguro: conserva el núcleo SDD y los agents del stack detectado, y descarta solo los de lenguajes que no aplican. Un repo multi-lenguaje conserva la unión de sus stacks; si no reconoce ninguno, no poda por lenguaje (modo conservador). Opcionalmente puedes acotar por capacidad con `--profile` (default `full`); `--all-agents` instala el catálogo completo. Con `--dry-run` imprime el plan (agentes, MCP, LSP y plugins) y no escribe nada.

Luego ejecuta 7 fases en orden:

| # | Fase | Qué ocurre |
|---|---|---|
| 1 | Archivos raíz | Fusiona `opencode.json`, `skills-lock.json` y `.gitignore` |
| 2 | `.opencode/` | Agents, commands, plugins, CLIs, manual, `AGENTS.md` y templates |
| 3 | `.agents/` | Skills y el router que decide cuál se carga |
| 4 | `docs/` | Crea la estructura de documentación — lo omite con `--skip-docs` |
| 5 | Documentación | README y `docs/PROJECT.md` del pack |
| 6 | Plugins npm | Instala los plugins npm que pida el plan — hoy el pack solo trae plugins locales V2, así que se omite |
| 7 | Verificación | Recuenta agents, commands y skills, y comprueba los MCPs |

Termina con un resumen que imprime el **recuento real instalado**.

### Qué aparece en tu proyecto

| Ruta | Contenido |
|---|---|
| `.opencode/agents/` | Agents filtrados por tu stack/perfil (o la biblioteca completa con `--all-agents`) |
| `.opencode/commands/` | Slash commands |
| `.opencode/bin/` | CLIs de validación (sin los scripts que solo verifican el pack maestro) |
| `.opencode/AGENTS.md` | Reglas globales de comportamiento |
| `.agents/skills/` | Skills + router |
| `docs/` | Estructura de documentación |
| `opencode.json` | **Generado desde el perfil** y fusionado con lo tuyo: MCP, LSP y plugins del plan, sin pisar tus claves |
| `.opencode/.stack` | Marcador del perfil aplicado (`flutter`, `node`, `node+python`...) |
| `.opencode/.pruned-agents` | Agentes que el perfil descartó; lo usa el `smoke-test` del proyecto para comprobar que ninguna superficie de dispatch los nombra |
| `.gitignore` | **Fusionado**: conserva tus reglas y añade las del pack |
| `skills-lock.json` | **Fusionado**: estado de las skills |

**No se pisa nada**: si ya tienes `opencode.json` o `.gitignore`, el pack solo añade las entradas que faltan. Repetir la instalación es seguro (**idempotente**): no duplica carpetas ni crea anidados.

**El payload se poda**: los 12 scripts que solo sirven para verificar el pack maestro (`installer-test.js`/`.ps1`, `installer-parity`, `battery-meta-test`, `hookify-test`, `eval-static`, `eval-live`, `eval-live-lint`, `build-router-rows`, `measure-tokens`, `route-check`, `sync-surfaces`) no se copian: **195 KB menos** y ningún comando que falle por no existir `evals/` o por el router podado. La auto-instalación (destino = pack) los conserva.

### Parámetros

Cada flag de `init-opencode.js` con su equivalente en el `.ps1`:

| Node | PowerShell | Efecto |
|---|---|---|
| `--project-path <ruta>` | `-ProjectPath <ruta>` | Proyecto destino (por defecto, el directorio actual) |
| `--pack-path <ruta>` | `-PackPath <ruta>` | Origen del pack (por defecto, la carpeta del propio script) |
| `--stack <nombre>` | `-Stack <nombre>` | Fuerza el stack; si se omite, se detecta automáticamente |
| `--profile <nombre>` | `-Profile <nombre>` | Perfil de capacidad: `core`, `web`, `backend`, `mobile`, `devops`, `data`, `network`, `oss`, `full` (default: `full`) |
| `--all-agents` | `-AllAgents` | Instala la biblioteca completa (sin filtro de stack ni de perfil) |
| `--skip-install` | `-SkipInstall` | Omite la instalación de plugins npm |
| `--dry-run` | — *(solo Node)* | Imprime el plan del proyecto y no escribe ni modifica nada |
| `--skip-docs` | `-SkipDocs` | Omite la estructura de `docs/` |

`--force` / `-Force` se aceptan por compatibilidad, pero no cambian nada: el instalador nunca pregunta y siempre sobreescribe.

**Códigos de salida:** `0` = instalación completa. `1` = hubo al menos un error de copia (revisa la línea `Errores:` del resumen). Las advertencias de conteo no cambian el código: sólo un error real lo hace. Los dos instaladores comparten el contrato y la CI lo verifica.

### Actualizar

Vuelve a ejecutar el mismo comando con la misma ruta. Como la instalación es idempotente, actualiza lo que haya cambiado sin duplicar nada ni pisar tus archivos.

## Verificación, CI y EDD

### Batería local

Se corre desde la raíz del pack:

| Chequeo | Comando | Estado |
|---|---|---|
| Prosa: enlaces rotos y mojibake (R1–R7) | `node .opencode/bin/lint-docs.js` | **278 .md · 0 hallazgos** |
| Los bloques `## Counts` reflejan lo real | `node .opencode/bin/counts.js --check` | **exit 0** |
| Cableado: command → agent → skill (W1–W8) | `node .opencode/bin/wiring-test.js` | **8/8** |
| Frontmatter de agents, skills y commands | `node .opencode/bin/validate-frontmatter.js` | **535 · 0 fallos** |
| Salud general del pack | `node .opencode/bin/smoke-test.js` | **39/39** |
| El instalador no rompe nada | `node .opencode/bin/installer-test.js` | **51/51** |
| El instalador legado | `powershell -ExecutionPolicy Bypass -File .opencode/bin/installer-test.ps1` | **49/49** |
| Paridad Node ↔ PowerShell | `node .opencode/bin/installer-parity.js` | **0 diferencias** (flutter, node, fusión V1/V2, reinstalación encima) + mismo exit con errores |
| La batería falla cuando tiene que fallar | `node .opencode/bin/battery-meta-test.js` | **29/29** · cada verificador detecta su defecto; los guards de `eval-live` (selección vacía, 429, timeout, informe pisado, reintento de defensa, `--compare` sin regresión y con modelo distinto, baseline parcial) se prueban al revés con un CLI falso, E12/E13 se prueban con mutaciones que engordan el router y router-detail, y borrar la normalización win32 de `hookify` enrojece el gate del plugin |
| Los hooks de `hookify` sobre el plugin real | `node .opencode/bin/hookify-test.js` | **27/27** · importa el `.ts` (sin API ni opencode), dispara eventos y comprueba que `.env` de win32 bloquea, `.env.example`/`id_rsa.pub` pasan y el log redacta Bearer/DSN |
| Invariantes de comportamiento | `node .opencode/bin/eval-static.js` | **29/29** |
| Dataset de Nivel 2 consistente (sin API) | `node .opencode/bin/eval-live-lint.js` | **exit 0** · ids únicos, una aserción por caso, esquema cerrado |
| Nivel 2 antes/después con el mismo modelo | `node .opencode/bin/eval-live.js --compare` | **0 llamadas a API** · baseline por `(stack, modelo)` en `evals/results/baselines/`; exit `1` si hay regresión, `4` si no es comparable |
| Presupuesto de tokens | `node .opencode/bin/measure-tokens.js --installed` | **51 %** pack · **51 %** perfil · suelo 30 % sobre el peor |

### Gate en CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) corre **en cada push y en cada pull request** en **dos jobs**: `verify` (Windows, con **ambos** instaladores y el test de paridad entre ellos) y `linux` (Ubuntu, con el instalador Node). Un cambio que rompa cualquier chequeo **no llega**.

`measure-tokens` corre ahí **solo informativo** (`continue-on-error`). Sale en **verde** cuando se cumple el suelo del 30 % y en rojo si cae por debajo. **La meta del 40 % se reporta como `MET`** (no como fallo si no se alcanza): un objetivo aspiracional que hace enrojar un comando que todo el mundo ejecuta en local, mientras la CI lo deja pasar, es una métrica sobre la que nadie actúa. El suelo real lo fija el caso `E7`.

> **Cómo se sostiene el suelo (2026-11-10).** Con los plugins V1 fuera del pack, el ahorro máximo posible sin tocar `AGENTS.md` era del 24 %: los 350 tokens de plugins eran la mitad de la palanca. Al corregir el conteo de MCP — se leía `mcp.servers` como si fuera un servidor único y ahora cuenta los 2 reales — el boot subió a ~2221 y E7 se puso en rojo. No se maquilló el número: se comprimió `AGENTS.md` de 5682 a 4701 B (~310 tokens menos) y el ahorro volvió a **33 %**. La cuenta que fija el techo: cada MCP son ~400 tokens y el perfil decide cuántos hay, así que el suelo del 30 % exige que `AGENTS.md` quepa en ~5 KB cuando el proyecto arranca con dos MCPs. El perfil instalado arranca con uno solo (context7), así que mide **47 %**; desde `E7` el gate se aplica a `min(pack, perfil)`, de modo que medir el perfil **no** baja el listón: el 33 % del pack sigue siendo el que manda, y un perfil que engorde tampoco pasa. Hoy (2026-12-10), con los MCPs opcionales fuera del boot, mide **51 % pack / 51 % perfil**.

### Las 13 invariantes

Los casos viven en [`evals/cases/static.json`](evals/cases/static.json) — son **datos**, no código: añadir una regresión no exige tocar el runner. El diseño completo está en [`evals/README.md`](evals/README.md).

| Id | Qué protege |
|---|---|
| E1 | `AGENTS.md` no vuelve a autorizar commits automáticos |
| E2 | las 9 conductas obligatorias siguen completas |
| E3 | la baseline de Prompt Defense sigue presente |
| E4 | todo agent referencia esa baseline |
| E5 | 0 huérfanos en agents, skills y commands |
| E6 | cada puntero de sección resuelve a un encabezado |
| E7 | el ahorro no cae del 30 % ni en el pack ni en el perfil instalado |
| E8 | los 4 gates del ciclo SDD existen |
| E9 | la conducta de consentimiento git sigue intacta |
| E10 | cada gate del SDD declara el siguiente eslabón de la cadena |
| E11 | todo comando de build figura como `/nombre` en el router |
| E12 | el router respeta su presupuesto y no pierde filas de despacho |
| E13 | router-detail respeta su presupuesto de 6.000 B |

### Presupuesto de tokens

`measure-tokens` compara contra la baseline histórica del PRD `2026-08-12-optimize-pack-token-consumption`. **La baseline no se reescribe** — actualizarla haría que la meta fuera auto-cumplible.

```text
AGENTS.md   4183 bytes (~1046 tokens)
MCP         1 (context7) ~ 400 tokens + 15 opt-in (solo al activarlos)
plugins     ninguno (hookify es local y no añade tools)
boot        ~1446 tokens   vs baseline ~2948
SAVINGS     51%            suelo 30% PASS · meta 40% MET
```

**Lo que ese número no cubre.** OpenCode anuncia en cada paso del modelo la descripción de cada skill —`id + name + description`, nunca el cuerpo—, y esa lista **no está en `bootTokens`**:

| Concepto | Coste | ¿Siempre? |
|---|---:|---|
| `AGENTS.md` + MCP + plugins | ~1 446 tok | ✅ sí (lo que mide el número de arriba) |
| 61 descripciones de skills | ~1 883 tok | ✅ sí — se listan en cada paso |
| 87 descripciones de agents | ~2 165 tok | ✅ sí |
| **boot real** | **~5 494 tok** | |
| Cuerpos `SKILL.md` | — | ❌ bajo demanda |
| Router de despacho (`router`) | ~1 846 tok | ❌ solo al dispatchar |
| `/route` | ~3 158 tok | ❌ solo si se pide |

No se pliega a `savingsPct` porque **la baseline no tiene su propio catálogo**: meterlo ahí falsearía el porcentaje que exige `E7`. Para ocultar un skill de la lista sin eliminarlo existe `opencode/autoinvoke: false` — se sigue pudiendo cargar por id.

## Por dónde empezar (resumen)

- **Nuevo en el pack/proyecto**: instala (`node init-opencode.js --project-path <ruta>`) → `opencode .` → `/project-init` → `/start-here` o `/route "..."`.
- **Ya conozco la tarea**: usa `/flow-feature|bugfix|refactor|security` o `/orchestrate` para tareas complejas; comandos puntuales (`/code-review`, `/quick-prd`) para tareas chicas.
- **Solo quiero entender el plan de instalación**: `node init-opencode.js --dry-run --project-path <ruta>`.

## Estructura

```text
.
├── README.md                  Este documento
├── init-opencode.js           Instalador (Windows / Linux / macOS)
├── init-opencode.ps1          Instalador alternativo para Windows
├── opencode.json              Configuración del pack (MCP, LSP, sin plugins npm)
├── skills-lock.json           Estado de las skills
├── .gitignore                 Reglas de exclusión
├── .github/workflows/ci.yml   Gate de CI
├── docs/                      Plantillas y documentación
├── evals/                     Casos de regresión (EDD)
├── .agents/skills/            Skills + el router (dispatcher)
└── .opencode/
    ├── AGENTS.md              Reglas globales de comportamiento
    ├── AGENTS_INDEX.md        Índice de agents (autogenerado)
    ├── agents/                Agents
    ├── commands/              Slash commands
    ├── bin/                   CLIs de validación y utilidades
    ├── manual/                Documentación de referencia
    ├── plugins/               Hooks de comportamiento
    └── templates/             Plantillas (PROJECT.md, etc.)
```

Los ficheros `AGENTS_INDEX.md`, `skills/INDEX.md` y los bloques `## Counts` son **autogenerados**: se regeneran en cada instalación, así que nunca llevan cifras falsas.
