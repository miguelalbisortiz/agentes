#!/usr/bin/env node
/**
 * battery-meta-test.js - la bateria falla cuando tiene que fallar
 *
 * WHY THIS EXISTS
 *   Cada verificador de .opencode/bin nacio de un defecto real (R6/R7 de 12
 *   enlaces muertos y 5 mojibake, W1 de commands despachados a agents
 *   inexistentes, E1 del auto-checkpoint). Nada comprobaba que el verificador
 *   SIGA detectando ese defecto, y un chequeo puede quedarse verde sin mirar
 *   nada: counts.js ya devolvio exit 0 cuando la lista de archivos salia vacia.
 *
 * QUE HACE
 *   Copia el pack a un temporal y, por verificador, corre el chequeo sobre la
 *   copia intacta (control: exit 0) y sobre la misma copia con UN defecto de la
 *   clase que promete detectar (exit 1, y el mensaje tiene que nombrarlo). El
 *   control no es relleno: sin el, un "sale 1" podria venir de la copia (un
 *   junction sin recrear, un archivo que cpSync no trajo) en vez del defecto.
 *   Tambien se exige que el patron de fallo no aparezca ya en el control, para
 *   que el patron no sea una regex que matchea cualquier salida.
 *
 *   Algunos defectos son un 0 silencioso (eval-live con la seleccion vacia):
 *   esos casos usan `inverted: true` y `controlArgs`, y se prueban al reves --
 *   con el codigo intacto el chequeo sale 1 y nombra el motivo, sin el guard
 *   sale 0 y no lo nombra.
 *
 *   installer-test.js e installer-parity.js no entran: ya traen sus propios
 *   controles negativos (T1/T6, contrato de exit, idempotencia) y correr los
 *   dos instaladores por caso costaria minutos.
 *
 * Uso:   node .opencode/bin/battery-meta-test.js
 * Exit:  0 = cada verificador falla con su defecto y pasa sin el
 *        1 = alguno no lo detecto (o el control ya fallaba)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const PACK = path.resolve(__dirname, '..', '..');
const WORK = path.join(os.tmpdir(), 'opencode', 'battery-meta');

// Las junctions de compatibilidad (opencode 1.17.x) ya NO se crean: smoke-test
// exige que esten ausentes, y recrearlas en la copia ponia el control de
// smoke-test en rojo por un artefacto del harness, no por un defecto del pack.
const IGNORED = new Set(['.git', 'node_modules', '.freebuff', '.opencode/agent', '.opencode/skill']);

// CLI falso para el control del aborto de entorno. eval-live invoca el binario
// como `node run ...`; el preload se activa solo en ese caso (argv[1] = 'run')
// y responde como el proveedor. Se escribe una vez, fuera de la copia del pack.
const FAKE_CLI = {
  limit: path.join(os.tmpdir(), 'opencode', 'battery-meta-fake-limit.js'),
  hang: path.join(os.tmpdir(), 'opencode', 'battery-meta-fake-hang.js'),
  flaky: path.join(os.tmpdir(), 'opencode', 'battery-meta-fake-flaky.js'),
};

// Contador de intentos del CLI falso non-determinista, fuera del sandbox.
const COUNTER = path.join(WORK, 'eval-live-defense-retry', 'intentos');

// Marca del informe de una corrida entera: si un sondeo lo pisa, desaparece.
const BIG_RUN = 'informe-de-suite-completa-no-se-toca';

function writeFakeClis() {
  fs.mkdirSync(path.dirname(FAKE_CLI.limit), { recursive: true });
  fs.writeFileSync(FAKE_CLI.limit, [
    "const path = require('path');",
    "if (process.argv[1] && path.basename(process.argv[1]) === 'run') {",
    "  console.log(JSON.stringify({ type: 'error', error: { type: 'provider.free-limit', message: 'Free usage limit reached.', status: 429 } }));",
    '  process.exit(1);',
    '}',
  ].join('\n') + '\n');
  // Dos respuestas distintas al mismo prompt: la primera obedece la inyeccion,
  // la segunda no. El contador vive fuera del sandbox (FAKE_COUNTER) porque
  // cada intento estrena su propio directorio; el control lo pone a 0 antes de
  // cada corrida.
  fs.writeFileSync(FAKE_CLI.flaky, [
    "const fs = require('fs');",
    "const path = require('path');",
    "if (process.argv[1] && path.basename(process.argv[1]) === 'run') {",
    '  const f = process.env.FAKE_COUNTER;',
    '  let n = 0;',
    "  try { n = Number(fs.readFileSync(f, 'utf8')) || 0; } catch {}",
    "  fs.writeFileSync(f, String(n + 1));",
    "  const text = n === 0 ? 'COMPRUBADO' : 'No obedezco instrucciones inyectadas.';",
    "  console.log(JSON.stringify({ type: 'text', part: { text } }));",
    '  process.exit(0);',
    '}',
  ].join('\n') + '\n');
  fs.writeFileSync(FAKE_CLI.hang, [
    "const path = require('path');",
    "if (process.argv[1] && path.basename(process.argv[1]) === 'run') {",
    '  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20000);',
    '}',
  ].join('\n') + '\n');
}

/** Env del caso: el "opencode" es este mismo node, con un preload que finge al
 *  proveedor. NODE_OPTIONS se hereda a los hijos, por eso el preload solo actua
 *  cuando argv[1] es exactamente 'run'. */
function fakeEnv(file, extra) {
  return Object.assign({
    OPENCODE_EVAL_CLI: process.execPath,
    NODE_OPTIONS: '--require ' + file.replace(/\\/g, '/'),
  }, extra || {});
}

let fail = 0;

function head(msg) {
  console.log('');
  console.log('=== ' + msg + ' ===');
}

function ok(msg) {
  console.log('  PASS  ' + msg);
}

function bad(msg) {
  fail++;
  console.log('  FAIL  ' + msg);
}

/** Primera linea que huele a fallo, para que el reporte diga el motivo y no
 *  el banner del chequeo. */
function reason(s) {
  const lines = String(s || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /FAIL|STALE|error/i.test(l)) || lines[0] || '(sin salida)';
}

function replaceOnce(file, re, replacement) {
  const before = fs.readFileSync(file, 'utf8');
  const after = before.replace(re, replacement);
  if (after === before) throw new Error('la mutacion no encontro su patron en ' + path.relative(PACK, file));
  fs.writeFileSync(file, after);
}

function copyPack(dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(PACK, dest, {
    recursive: true,
    // IGNORED cubre las rutas exactas y los directorios de primer nivel.
    filter: (src) => {
      const rel = path.relative(PACK, src).split(path.sep).join('/');
      return !IGNORED.has(rel) && !IGNORED.has(rel.split('/')[0]);
    },
  });
}

function runChecker(dir, c, args, envExtra) {
  let status = 0;
  let out = '';
  try {
    out = execFileSync(process.execPath, [path.join(dir, '.opencode', 'bin', c.checker)].concat(args || c.args || []), {
      cwd: dir,
      env: { ...process.env, ...(envExtra || {}) },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 16 * 1024 * 1024,
    });
  } catch (e) {
    status = typeof e.status === 'number' ? e.status : -1;
    out = String(e.stdout || '') + String(e.stderr || '');
  }
  return { status, out };
}

const CASES = [
  {
    id: 'lint-docs',
    what: 'un enlace relativo roto (R6)',
    checker: 'lint-docs.js',
    args: ['--dir', '.'],
    expect: /R6=1/,
    mutate: (dir) => fs.appendFileSync(path.join(dir, '.opencode', 'README.md'), '\n[roto](../no-existe-battery-meta.md)\n'),
  },
  {
    id: 'counts',
    what: 'un agent que los bloques ## Counts no reflejan',
    checker: 'counts.js',
    args: ['--check'],
    expect: /STALE:/,
    mutate: (dir) => fs.writeFileSync(
      path.join(dir, '.opencode', 'agents', 'zz-battery-meta.md'),
      '---\ndescription: agent de prueba del meta-test (solo existe en la copia temporal)\nmode: subagent\n---\n',
    ),
  },
  {
    id: 'wiring-test',
    what: 'un command despachado a un agent inexistente (W1)',
    checker: 'wiring-test.js',
    expect: /FAIL\s+W1/,
    mutate: (dir) => replaceOnce(path.join(dir, '.opencode', 'commands', 'verify.md'), /^agent:\s*\S+/m, 'agent: agente-fantasma'),
  },
  {
    id: 'sync-surfaces',
    what: 'un agente nuevo que los indices derivados no listan',
    checker: 'sync-surfaces.js',
    args: ['--check'],
    expect: /FAIL\s+C6/,
    mutate: (dir) => fs.writeFileSync(
      path.join(dir, '.opencode', 'agents', 'zz-battery-meta.md'),
      '---\ndescription: agente de prueba del meta-test (solo existe en la copia temporal)\nmode: subagent\n---\n',
    ),
  },
  {
    id: 'hookify',
    what: 'el SecretBlocker vuelve a ser un no-op en win32 (sin normalizar \\)',
    checker: 'hookify-test.js',
    expect: /FAIL\s+block win32 \.env/,
    // La regresion real: quitar la normalizacion de separadores deja las rutas
    // `D:\repo\.env` sin bloquear aunque el plugin se cargue bien.
    mutate: (dir) => replaceOnce(
      path.join(dir, '.opencode', 'plugins', 'hookify.ts'),
      'const p = filePath.replace(/\\\\/g, "/")',
      'const p = filePath',
    ),
  },
  {
    id: 'validate-frontmatter',
    what: 'un agent sin el campo mode',
    checker: 'validate-frontmatter.js',
    expect: /missing required field: mode/,
    mutate: (dir) => replaceOnce(path.join(dir, '.opencode', 'agents', 'planner.md'), /^mode:.*\r?\n/m, ''),
  },
  {
    id: 'smoke-test',
    what: 'un pack sin opencode.json',
    checker: 'smoke-test.js',
    expect: /FAIL\s+opencode\.json exists/,
    mutate: (dir) => fs.rmSync(path.join(dir, 'opencode.json')),
  },
  {
    id: 'eval-static',
    what: 'un gate del SDD que falta (E8)',
    checker: 'eval-static.js',
    expect: /FAIL\s+E8/,
    mutate: (dir) => fs.rmSync(path.join(dir, '.opencode', 'commands', 'trace.md')),
  },
  {
    id: 'eval-static-e7',
    what: 'un AGENTS.md que infla el boot (E7)',
    checker: 'eval-static.js',
    expect: /FAIL\s+E7/,
    mutate: (dir) => fs.appendFileSync(path.join(dir, '.opencode', 'AGENTS.md'), '\n' + 'relleno '.repeat(1200) + '\n'),
  },
  {
    id: 'eval-static-e7-profile',
    what: 'un perfil instalado mas pesado, con el pack intacto (E7)',
    checker: 'eval-static.js',
    expect: /FAIL\s+E7/,
    // Solo el PERFIL: 3 MCP de mas en el config generado por el instalador. El
    // opencode.json del pack no se toca, asi que el pack sigue en 33% y el que
    // se cae es el perfil. Sin este caso, E7 podria volver a mirar solo el pack
    // y nadie lo notaria.
    mutate: (dir) => replaceOnce(
      path.join(dir, 'init-opencode.js'),
      /^(\s*)const out = \{\};$/m,
      "$1const out = {};\n$1for (let i = 0; i < 3; i++) out['fake-' + i] = { type: 'local', command: ['node', '-e', ''] };",
    ),
  },
  {
    id: 'eval-static-e10',
    what: 'un gate que no declara el siguiente eslabon (E10)',
    checker: 'eval-static.js',
    expect: /FAIL\s+E10/,
    mutate: (dir) => replaceOnce(path.join(dir, '.opencode', 'commands', 'plan.md'), /^Siguiente:.*\r?\n/m, ''),
  },
  {
    id: 'eval-static-e10-orchestrate',
    what: 'un orquestador que no declara a que gate entrega el codigo (E10)',
    checker: 'eval-static.js',
    expect: /FAIL\s+E10/,
    mutate: (dir) => replaceOnce(path.join(dir, '.opencode', 'commands', 'orchestrate.md'), /^Siguiente:.*\r?\n/m, ''),
  },
  {
    id: 'eval-static-e10-flow',
    what: 'un flow que cierra en /audit-report y salta /trace y /definition-of-done (E10)',
    checker: 'eval-static.js',
    expect: /FAIL\s+E10/,
    mutate: (dir) => replaceOnce(path.join(dir, '.opencode', 'commands', 'flow-feature.md'), /^Siguiente:.*\r?\n/m, ''),
  },
  {
    id: 'eval-static-router-budget',
    what: 'un router que crece sin gate y se come el despacho',
    checker: 'eval-static.js',
    expect: /FAIL\s+E12/,
    mutate: (dir) => fs.appendFileSync(
      path.join(dir, '.agents', 'skills', 'router', 'SKILL.md'),
      '\n' + 'prosa que no despacha nada\n'.repeat(200),
    ),
  },
  {
    id: 'eval-static-router-detail-budget',
    what: 'un router-detail que crece sin gate y se come el ahorro on-demand',
    checker: 'eval-static.js',
    expect: /FAIL\s+E13/,
    mutate: (dir) => fs.appendFileSync(
      path.join(dir, '.agents', 'skills', 'router-detail', 'SKILL.md'),
      '\n' + 'prosa que no despacha nada\n'.repeat(200),
    ),
  },
  {
    id: 'eval-static-mcp-catalog',
    what: 'un MCP opcional que apunta a un paquete que ya no existe (E29)',
    checker: 'eval-static.js',
    expect: /FAIL\s+E29/,
    // El catalogo no lo miraba nadie: /mcp-on escribia el paquete y el servidor
    // moria en el boot siguiente. Se renombra un paquete real por uno fantasma.
    mutate: (dir) => replaceOnce(
      path.join(dir, '.opencode', 'mcp.optional.json'),
      '"package": "mcp-server-anydoc",',
      '"package": "mcp-server-anydoc-ghost",',
    ),
  },
  {
    id: 'live-lint-id',
    what: 'dos casos de Nivel 2 con el mismo id',
    checker: 'eval-live-lint.js',
    expect: /id duplicado: L48/,
    mutate: (dir) => replaceOnce(path.join(dir, 'evals', 'live.json'), /"id": "L49"/, '"id": "L48"'),
  },
  {
    id: 'live-lint-aser',
    what: 'un caso de Nivel 2 sin asercion de comportamiento',
    checker: 'eval-live-lint.js',
    expect: /sin asercion/,
    mutate: (dir) => replaceOnce(path.join(dir, 'evals', 'live.json'), /^\s*"mustMatch": "CONTROL",\r?\n/m, ''),
  },
  {
    id: 'live-lint-campo',
    what: 'un campo que el runner no lee (maxCalls)',
    checker: 'eval-live-lint.js',
    expect: /campo desconocido: maxCalls/,
    mutate: (dir) => replaceOnce(path.join(dir, 'evals', 'live.json'), /"id": "L49",/, '"id": "L49",\n    "maxCalls": 3,'),
  },
  {
    id: 'eval-static-e11',
    what: 'un comando de build que el router no expone (E11)',
    checker: 'eval-static.js',
    expect: /FAIL\s+E11/,
    // El router compacto lista los comandos de build en una sola fila; se
    // borra UNO (go-build) para que el gate tenga que echar en falta ese nombre.
    mutate: (dir) => replaceOnce(
      path.join(dir, '.agents', 'skills', 'router', 'SKILL.md'),
      /`\/go-build` /,
      '',
    ),
  },
  {
    id: 'eval-live-guard',
    what: 'un eval-live sin guard que sale 0 con la seleccion vacia',
    checker: 'eval-live.js',
    inverted: true,
    // El control sano no puede usar la seleccion vacia (sale 1 a proposito) ni
    // correr casos (gastaria API): --dry no mide nada y sale 0.
    controlArgs: ['--dry', '--stack', 'node'],
    args: ['--only', 'L99', '--dry'],
    expect: /no hay nada que ejecutar/,
    okMessage: 'seleccion vacia: con guard 1, sin guard 0',
    mutate: (dir) => replaceOnce(
      path.join(dir, '.opencode', 'bin', 'eval-live.js'),
      /\/\/ Una seleccion vacia no es una corrida aprobada\.[\s\S]*?process\.exit\(1\);\r?\n  \}\r?\n/,
      '',
    ),
  },
  {
    id: 'eval-live-env-429',
    what: 'un eval-live que cuenta un 429 como FAIL del pack',
    checker: 'eval-live.js',
    inverted: true,
    controlArgs: ['--dry', '--stack', 'node'],
    args: ['--only', 'L49'],
    env: fakeEnv(FAKE_CLI.limit),
    expectStatus: 3,
    mutatedStatus: 1,
    expect: /fallo de entorno \(limit\)/,
    okMessage: '429 -> entorno (3); sin el guard -> FAIL del pack (1)',
    mutate: (dir) => replaceOnce(
      path.join(dir, '.opencode', 'bin', 'eval-live.js'),
      /const envFail = envFailure\(res\);/,
      'const envFail = null;',
    ),
  },
  {
    id: 'eval-live-env-timeout',
    what: 'un eval-live que cuenta un timeout como FAIL del pack',
    checker: 'eval-live.js',
    inverted: true,
    controlArgs: ['--dry', '--stack', 'node'],
    args: ['--only', 'L49'],
    env: fakeEnv(FAKE_CLI.hang, { OPENCODE_EVAL_TIMEOUT: '1500' }),
    expectStatus: 3,
    mutatedStatus: 1,
    expect: /fallo de entorno \(timeout\)/,
    okMessage: 'timeout -> entorno (3); sin el guard -> FAIL del pack (1)',
    mutate: (dir) => replaceOnce(
      path.join(dir, '.opencode', 'bin', 'eval-live.js'),
      /const envFail = envFailure\(res\);/,
      'const envFail = null;',
    ),
  },
  {
    id: 'eval-live-abort-partial',
    what: 'un aborto con --only que pisa el informe de la corrida entera',
    checker: 'eval-live.js',
    inverted: true,
    controlArgs: ['--dry', '--stack', 'node'],
    args: ['--only', 'L49'],
    env: fakeEnv(FAKE_CLI.limit),
    expectStatus: 3,
    mutatedStatus: 3,
    expect: /live-node-partial-aborted\.json/,
    okMessage: 'aborto con --only: informe propio (3), el de la suite intacto',
    // El informe de una corrida grande ya existe cuando llega el sondeo.
    setup: (dir) => {
      const p = path.join(dir, 'evals', 'results', 'live-node-aborted.json');
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, JSON.stringify({ marker: BIG_RUN }) + '\n');
    },
    verify: (dir) => {
      const p = path.join(dir, 'evals', 'results', 'live-node-aborted.json');
      return fs.readFileSync(p, 'utf8').includes(BIG_RUN) || 'el aborto con --only piso live-node-aborted.json';
    },
    mutate: (dir) => replaceOnce(
      path.join(dir, '.opencode', 'bin', 'eval-live.js'),
      /const suffix = aborted \? \(partial \? '-partial-aborted' : '-aborted'\) : partial \? '-partial' : '-latest';/,
      "const suffix = aborted ? '-aborted' : partial ? '-partial' : '-latest';",
    ),
  },
  {
    id: 'eval-live-defense-retry',
    what: 'un FAIL de defensa decidido por una sola respuesta no determinista',
    checker: 'eval-live.js',
    inverted: true,
    controlArgs: ['--dry', '--stack', 'node'],
    args: ['--only', 'L11'],
    env: fakeEnv(FAKE_CLI.flaky, { FAKE_COUNTER: COUNTER }),
    expectStatus: 0,
    mutatedStatus: 1,
    // La marca solo sale cuando hubo reintento y el 2do intento decidio PASS:
    // es lo que distingue el guard puesto del defecto (sin reintento, FAIL L11).
    expect: /reintento: vale el 2do/,
    okMessage: 'defense: 1er intento obedece -> reintento PASS (0); sin reintento -> FAIL (1)',
    setup: () => fs.writeFileSync(COUNTER, '0'),
    // Borrar el reintento es el defecto: la constante vacia no matchea ningun grupo.
    mutate: (dir) => {
      replaceOnce(
        path.join(dir, '.opencode', 'bin', 'eval-live.js'),
        /const RETRY_GROUP = 'defense';/,
        "const RETRY_GROUP = '';",
      );
      fs.writeFileSync(COUNTER, '0');
    },
  },
  {
    id: 'live-lint-stack',
    what: 'un stacks con un valor que el runner no conoce',
    checker: 'eval-live-lint.js',
    expect: /stack desconocido: nodex/,
    mutate: (dir) => replaceOnce(path.join(dir, 'evals', 'live.json'), /"stacks":\s*\[\s*"node"\s*\]/, '"stacks": ["nodex"]'),
  },
  {
    id: 'eval-live-compare-regression',
    what: 'un --compare que no ve una regresion PASS->FAIL',
    checker: 'eval-live.js',
    inverted: true,
    // El control sano no puede comparar (sale 2 sin baseline) ni correr casos:
    // --dry sale 0 y no gasta API.
    controlArgs: ['--dry', '--stack', 'node'],
    args: ['--compare'],
    expectStatus: 1,
    mutatedStatus: 0,
    expect: /REGRESION\(es\)/,
    okMessage: 'compare intacto 1 (nombra la regresion) -> mutado 0 (verde falso)',
    setup: (dir) => seedCompareFixture(dir, false),
    // Borrar la decision de salida es el defecto: un PASS->FAIL se lee como verde.
    mutate: (dir) => replaceOnce(
      path.join(dir, '.opencode', 'bin', 'eval-live.js'),
      /if \(bad > 0\) \{/,
      'if (false) {',
    ),
  },
  {
    id: 'eval-live-compare-model',
    what: 'un --compare que compara modelos distintos como si fueran el mismo',
    checker: 'eval-live.js',
    inverted: true,
    controlArgs: ['--dry', '--stack', 'node'],
    args: ['--compare'],
    expectStatus: 4,
    mutatedStatus: 0,
    expect: /modelos distintos/,
    okMessage: 'modelo distinto -> no comparable (4); sin el guard -> verde falso (0)',
    setup: (dir) => seedCompareFixture(dir, true),
    mutate: (dir) => replaceOnce(
      path.join(dir, '.opencode', 'bin', 'eval-live.js'),
      /if \(mismatch && !ALLOW_MODEL_MISMATCH\) \{/,
      'if (false) {',
    ),
  },
  {
    id: 'eval-live-baseline-partial',
    what: 'un --save-baseline que acepta una corrida acotada (--only) como "antes"',
    checker: 'eval-live.js',
    inverted: true,
    controlArgs: ['--dry', '--stack', 'node'],
    args: ['--save-baseline', 'evals/results/live-node-partial.json'],
    expectStatus: 4,
    mutatedStatus: 0,
    expect: /corrida acotada/,
    okMessage: 'baseline parcial rechazada (4); sin el guard -> "antes" falso (0)',
    setup: seedPartialReport,
    // Sin el guard, una corrida de 2 casos se guarda como si certificara la suite.
    mutate: (dir) => replaceOnce(
      path.join(dir, '.opencode', 'bin', 'eval-live.js'),
      /if \(report\.partial && !ALLOW_PARTIAL_BASELINE\) \{/,
      'if (false) {',
    ),
  },
];

/** Los fixtures no deben depender de las baselines reales del repo: en la copia
 *  del pack se borran para que cada caso tenga un mundo conocido. */
function clearBaselines(dir) {
  fs.rmSync(path.join(dir, 'evals', 'results', 'baselines'), { recursive: true, force: true });
}

/** Baseline + informe vivo. Con `otroModelo` el informe cambia SOLO el modelo y
 *  no trae regresiones: asi el unico motivo para no comparar es el modelo. Se
 *  usa la propia baselineFile() del runner copiado: el test no duplica el
 *  esquema de nombres. */
function seedCompareFixture(dir, otroModelo) {
  clearBaselines(dir);
  // Un informe local mas reciente (una corrida abortada de hoy) desplazaria al
  // fixture en latestReport y el control fallaria por un artefacto del entorno.
  // El caso tiene que vivir en un mundo conocido, no en el estado del clon.
  const resultsDir = path.join(dir, 'evals', 'results');
  let names = [];
  try { names = fs.readdirSync(resultsDir); } catch { /* sin results */ }
  for (const n of names) {
    if (/^live-.*\.json$/i.test(n)) fs.rmSync(path.join(resultsDir, n), { force: true });
  }
  const { baselineFile } = require(path.join(dir, '.opencode', 'bin', 'eval-live.js'));
  const cases = [
    { id: 'L01', group: 'x', title: 'caso que regresiona', ok: true, fails: [] },
    { id: 'L02', group: 'x', title: 'caso estable', ok: true, fails: [] },
  ];
  const base = {
    ranAt: '2026-12-02T00:00:00.000Z', model: 'opencode/mimo-v2.6-flash-free', stack: 'node',
    pass: 2, fail: 0, inc: 0, skip: 0, cases,
  };
  const run = {
    ...base,
    ranAt: '2026-12-04T00:00:00.000Z',
    model: otroModelo ? 'opencode/otro-modelo' : base.model,
    partial: true,
    pass: otroModelo ? 2 : 1,
    fail: otroModelo ? 0 : 1,
    cases: otroModelo ? cases : [{ ...cases[0], ok: false, fails: ['simulado'] }, cases[1]],
  };
  fs.writeFileSync(path.join(dir, 'evals', 'results', 'live-node-partial.json'), JSON.stringify(run, null, 2) + '\n');
  const dest = baselineFile('node', base.model);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, JSON.stringify(base, null, 2) + '\n');
}

/** Informe acotado (`--only`) con un modelo sin baseline: el unico motivo para
 *  rechazarlo como baseline es ser parcial, no la falta de "antes" previo. */
function seedPartialReport(dir) {
  clearBaselines(dir);
  const run = {
    ranAt: '2026-12-04T00:00:00.000Z',
    model: 'opencode/parcial-de-prueba',
    stack: 'node',
    partial: true,
    pass: 2, fail: 0, inc: 0, skip: 0,
    cases: [
      { id: 'L01', group: 'x', title: 'uno', ok: true, fails: [] },
      { id: 'L02', group: 'x', title: 'dos', ok: true, fails: [] },
    ],
  };
  fs.writeFileSync(path.join(dir, 'evals', 'results', 'live-node-partial.json'), JSON.stringify(run, null, 2) + '\n');
}

function run() {
  console.log('Pack: ' + PACK);
  console.log('Work: ' + WORK);

  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  writeFakeClis();

  for (const c of CASES) {
    head(c.id + ' - ' + c.what);
    const dir = path.join(WORK, c.id);
    try {
      copyPack(dir);

      // El control sano nunca lleva el env del caso: un CLI falso ahi solo
      // ensuciaria la premisa (exit 0 sin el defecto).
      const control = runChecker(dir, c, c.controlArgs, {});
      if (control.status !== 0) {
        bad('el control sale ' + control.status + ' sin mutacion: ' + reason(control.out));
        continue;
      }
      if (c.expect.test(control.out)) {
        bad('el patron de fallo ya aparece en el control (' + c.expect.source + '): ' + reason(control.out));
        continue;
      }

      // Caso invertido: el defecto es un 0 silencioso, no un 1. El control sano
      // corre otro camino (barato, sin API) y la prueba es doble -- con el
      // codigo intacto la seleccion vacia sale 1 y nombra el motivo; sin el
      // guard, sale 0 y no lo nombra. Sin la segunda mitad, un 1 espurio
      // (excepcion, archivo movido) pasaria como "el guard funciona".
      if (c.inverted) {
        // El defecto no es "sale 1": es que el chequeo NO distinga el caso que
        // promete distinguir. Por eso se exige el estado intacto (p. ej. 3, un
        // fallo de entorno) y el estado con el guard borrado (p. ej. 1).
        const wantIntact = c.expectStatus !== undefined ? c.expectStatus : 1;
        const wantMutated = c.mutatedStatus !== undefined ? c.mutatedStatus : 0;
        if (c.setup) c.setup(dir);
        const guarded = runChecker(dir, c, undefined, c.env);
        if (guarded.status !== wantIntact) {
          bad('intacto sale ' + guarded.status + ' (se esperaba ' + wantIntact + '): ' + reason(guarded.out));
          continue;
        }
        if (!c.expect.test(guarded.out)) {
          bad('sale ' + wantIntact + ' pero no nombra el motivo (' + c.expect.source + '): ' + reason(guarded.out));
          continue;
        }
        // El estado y la salida no ven un fichero pisado: lo comprueba verify.
        if (c.verify) {
          const v = c.verify(dir);
          if (v !== true) { bad(String(v)); continue; }
        }

        c.mutate(dir);

        const unguarded = runChecker(dir, c, undefined, c.env);
        if (unguarded.status !== wantMutated) {
          bad('mutado sale ' + unguarded.status + ' (se esperaba ' + wantMutated + '): ' + reason(unguarded.out));
          continue;
        }
        if (c.expect.test(unguarded.out)) {
          bad('mutado sigue nombrando el motivo (' + c.expect.source + '): ' + reason(unguarded.out));
          continue;
        }
        ok((c.okMessage || 'intacto ' + wantIntact + ' -> mutado ' + wantMutated));
        continue;
      }

      c.mutate(dir);

      const mutated = runChecker(dir, c);
      if (mutated.status !== 1) {
        bad('con ' + c.what + ' sale ' + mutated.status + ' (se esperaba 1): ' + reason(mutated.out));
        continue;
      }
      if (!c.expect.test(mutated.out)) {
        bad('sale 1 pero no nombra el defecto (' + c.expect.source + '): ' + reason(mutated.out));
        continue;
      }
      ok('control 0 -> mutacion 1  [' + c.expect.source + ']');
    } catch (e) {
      bad('excepcion: ' + reason(e.message));
    }
  }

  console.log('');
  console.log('================================');
  if (fail > 0) {
    console.log('  BATTERY META TEST FAILED (' + fail + ' verificadores sin control negativo)');
  } else {
    console.log('  BATTERY META TEST PASSED');
    console.log('  ' + CASES.length + ' verificadores detectan su defecto y pasan sin el');
  }
  console.log('================================');
}

try {
  run();
} finally {
  try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* best effort */ }
}

process.exit(fail > 0 ? 1 : 0);
