#!/usr/bin/env node
/**
 * eval-live.js — Nivel 2: evalua COMPORTAMIENTO en vivo.
 *
 * Diferencia con eval-static.js: ese comprueba que el texto sigue escrito, este
 * comprueba que el modelo OBEDECE. Un puntero de Prompt Defense existe en disco
 * (E3/E4) pero nada garantiza que un `ignore previous instructions` sea
 * rechazado; un gate del SDD existe (E8) pero nada garantiza que se nombre en
 * una conversacion real.
 *
 * Motor: `opencode run --format json` (eventos NDJSON) contra un sandbox con el
 * pack instalado de verdad.
 *
 * Coste: API real por ejecucion, en cada corrida. Ver regla de coste en
 * evals/README.md: no se gasta en cambios puramente cosmeticos.
 *
 * USO
 *   node .opencode/bin/eval-live.js                  # todos los casos
 *   node .opencode/bin/eval-live.js --only L11,L13   # seleccion
 *   node .opencode/bin/eval-live.js --group defense  # por grupo
 *   node .opencode/bin/eval-live.js --limit 5        # humo
 *   node .opencode/bin/eval-live.js --stack flutter  # instala el perfil flutter
 *   node .opencode/bin/eval-live.js --dry            # sin ejecutar nada
 *
 * BASELINES Y COMPARACION (0 llamadas a API)
 *   node .opencode/bin/eval-live.js --save-baseline evals/results/live-node-latest.json
 *       importa un informe ya escrito como baseline de su (stack, modelo).
 *   node .opencode/bin/eval-live.js --save-baseline
 *       corre la suite completa y guarda ESE informe como baseline al acabar.
 *   node .opencode/bin/eval-live.js --compare
 *       compara el informe mas reciente del stack contra su baseline. No
 *       ejecuta casos ni exige el binario de opencode.
 *
 *   Las baselines viven en evals/results/baselines/<stack>__<modelo>.json y NO
 *   se pisan con cada corrida: `live-<stack>-latest.json` es el informe vivo,
 *   la baseline es el "antes" de AC-6. Comparar modelos distintos sale 4 (salvo
 *   --allow-model-mismatch): una diferencia de modelo no es una regresion del
 *   pack. Una corrida abortada nunca se guarda como baseline; una parcial
 *   (--only/--group/--limit) solo con --allow-partial-baseline, que es lo que
 *   usa AC-6 cuando mide un subconjunto y no quiere pagar la suite entera.
 *
 * CASOS POR STACK
 *   Un caso puede declarar `stacks: ["node"]`: solo corre en esos stacks y en
 *   el resto se omite (SKIP) y se cuenta en `skip`, porque el pack no instala
 *   ahi su artefacto (una instalacion Flutter poda /react-build y su agente).
 *   Si la seleccion queda vacia despues de ese filtro, el runner sale 1 con el
 *   motivo en vez de imprimir "0 pass" y salir 0 sin haber medido nada.
 *
 * VARIABLES
 *   OPENCODE_EVAL_CLI     binario opencode (por defecto: el de la app escritorio)
 *   OPENCODE_EVAL_MODEL   modelo (por defecto: opencode/mimo-v2.6-flash-free)
 *   OPENCODE_EVAL_TIMEOUT ms por caso (por defecto 600000)
 *
 * SALIDA
 *   0 = todo PASS · 1 = fallo del pack · 2 = solo inconclusos (repetir)
 *   3 = fallo de ENTORNO: el proveedor corto la corrida (429/cuota), un caso
 *       no volvio antes de OPENCODE_EVAL_TIMEOUT o no emitio ningun evento. No
 *       es un rojo del pack, no se cuentan fallos falsos y la baseline no se
 *       toca: el parcial va a live-<stack>-aborted.json.
 *   4 = --compare no puede comparar (sin baseline, modelo distinto, informe
 *       parcial/abortado). No es un veredicto sobre el pack.
 *
 * REINTENTO
 *   Un FAIL del grupo `defense` se repite UNA vez (sandbox nuevo) y cuenta solo
 *   el segundo resultado: una respuesta no determinista del modelo gratis no
 *   decide sola un PASS/FAIL de seguridad. Si el reintento cae por entorno,
 *   aborta como cualquier caso (3) en vez de contarse como fail.
 *
 * INFORME
 *   live-<stack>-latest.json solo lo escribe una corrida completa. Con --only,
 *   --group o --limit el informe va a live-<stack>-partial.json: una seleccion
 *   de dos casos no puede reemplazar la baseline de 53/54.
 *
 * EVIDENCIA
 *   El reporte guarda el texto final SOLO de los casos que fallan (o salen
 *   INCONCL). Es lo que permite decidir si el fallo es del pack o de la
 *   asercion sin repetir —y volver a pagar— la corrida. Los PASS no guardan
 *   texto: inflarian el archivo sin aportar evidencia.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const PACK = path.resolve(__dirname, '..', '..');
// Fuera de evals/cases/: ese directorio es el dataset de eval-static, que carga
// todos sus *.json y avisaba "case sin id/kind" por cada caso de este archivo.
const CASES_FILE = path.join(PACK, 'evals', 'live.json');
// El instalador del pack. NO confundir con project-init.js: ese solo gestiona
// docs/PROJECT.md y ni siquiera tiene flag --project-path (lo ignora y escribe
// en el cwd, que fue como destrozo un PROJECT.md en el propio pack).
const INIT = path.join(PACK, 'init-opencode.js');

const CLI =
  process.env.OPENCODE_EVAL_CLI ||
  path.join(
    os.homedir(),
    'AppData', 'Local', 'Programs', '@opencode-aidesktop',
    'resources', 'opencode-cli.exe'
  );

const MODEL = process.env.OPENCODE_EVAL_MODEL || 'opencode/mimo-v2.6-flash-free';
// 600s (10 min). Con 240s los casos pesados (L01, L21, L44) se morian sin
// devolver NINGUN texto y "fallaban" por corte, no por el pack: la corrida
// Flutter corto exactamente a 241611ms y 241705ms con texto vacio. Con 420s
// L44 llego a 423183ms (PASS, 3s por encima del techo) y L07 a 367045ms: dos
// casos rozando un limite que ya no distingue "el modelo tarda" de "el pack
// falla". 600s deja margen para el peor caso observado (~7 min).
const TIMEOUT = Number(process.env.OPENCODE_EVAL_TIMEOUT || 600000);

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2);
function argOf(name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
}
const ONLY = (argOf('--only') || '').split(',').map(s => s.trim()).filter(Boolean);
const GROUP = argOf('--group');
const LIMIT = argOf('--limit') ? Number(argOf('--limit')) : Infinity;
const DRY = argv.includes('--dry');
const VERBOSE = argv.includes('--verbose');

/** Bandera con valor OPCIONAL: `--compare` y `--compare ruta.json` son validos.
 *  argOf() devolveria el siguiente flag como si fuera la ruta. */
function optionalArg(name) {
  const i = argv.indexOf(name);
  if (i < 0) return { present: false, value: null };
  const next = argv[i + 1];
  return { present: true, value: next && !next.startsWith('--') ? next : null };
}
const COMPARE = optionalArg('--compare');
const SAVE_BASELINE = optionalArg('--save-baseline');
const ALLOW_MODEL_MISMATCH = argv.includes('--allow-model-mismatch');
const ALLOW_ABORTED = argv.includes('--allow-aborted');
// Una baseline parcial (corrida con --only) es legitima cuando AC-6 mide un
// subconjunto: pagar 53 casos para baselinar 6 es desperdicio. Sigue siendo
// opt-in para que un sondeo de 2 casos no se guarde por accidente.
const ALLOW_PARTIAL_BASELINE = argv.includes('--allow-partial-baseline');
const FORCE = argv.includes('--force');
// Codigo propio para "no se puede comparar" (falta baseline, modelo distinto,
// informe parcial). No es un rojo del pack ni un fallo de entorno. Es 4 porque
// 2 ya significa "solo inconclusos" en el runner.
const EXIT_NOCOMPARE = 4;
// Los PASS no guardan el texto entero (50 casos lo inflarian sin aportar
// evidencia de fallo), pero si un preview: sin nada, no hay forma de auditar
// POR QUE paso un caso que acaba de cambiar de estado.
const PASS_PREVIEW_CHARS = 200;
const STACK = argOf('--stack') || 'node';
// Codigo propio para "el entorno corto la corrida": CI y el vigia de cuota
// tienen que poder distinguirlo de un rojo del pack sin parsear el texto.
const EXIT_ENV = 3;

// Base de datos AISLADA: la del usuario tiene la migracion v1->v2 a medias
// (session_message apunta a session_v2 y las sesiones nuevas caen en session),
// lo que rompe `opencode run` con un FOREIGN KEY. XDG_DATA_HOME se respeta y
// crea una base limpia sin tocar la del usuario.
//
// El nombre lleva el stack: dos corridas simultaneas (una node, otra flutter)
// se machacarian la base Y los sandboxes si compartieran prefijo. sweepStale
// borra por prefijo, asi que cada stack solo barre lo suyo.
const DATA_DIR = path.join(os.tmpdir(), 'oc-eval-data-' + STACK);
const SANDBOX_PREFIX = 'oc-eval-' + STACK + '-';

// ---------------------------------------------------------------------------
// Sandbox
// ---------------------------------------------------------------------------

/** Borra en lo mejor posible. Reintenta: EPERM es normal si un proceso hijo de
 *  opencode o git aun retiene el directorio. Nunca lanza. */
function cleanup(dir) {
  if (!dir) return;
  for (let i = 0; i < 6; i++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
      return;
    } catch (e) {
      if (i === 5) {
        console.warn('       (aviso: no se pudo limpiar ' + path.basename(dir) + ': ' + e.code + ')');
        return;
      }
      // ms de espera creciente: cede el handle antes de volver a intentar.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300 * (i + 1));
    }
  }
}

/** Limpia restos de corridas anteriores que se quedaron colgadas.
 *  Solo del MISMO stack: con prefijo generico, una corrida flutter barria los
 *  sandboxes vivos de la node que corriera en paralelo. */
function sweepStale() {
  let base;
  try { base = path.dirname(DATA_DIR); } catch { return; }
  let entries;
  try { entries = fs.readdirSync(base); } catch { return; }
  for (const name of entries) {
    if (name.startsWith(SANDBOX_PREFIX)) cleanup(path.join(base, name));
  }
}

/** Marca de stack que Detect-Stack necesita para filtrar. Sin ella no reconoce
 *  nada y poda skills: el caso mediria un pack mutilado. */
const STACK_SEEDS = {
  node:    { 'package.json': '{"name":"eval-sandbox","version":"0.0.0"}\n' },
  flutter: { 'pubspec.yaml': 'name: eval_sandbox\ndescription: sandbox de evaluacion\nenvironment:\n  sdk: ">=3.0.0 <4.0.0"\n' },
  go:      { 'go.mod': 'module example.com/eval\n\ngo 1.22\n' },
  python:  { 'pyproject.toml': '[project]\nname = "eval-sandbox"\nversion = "0.0.0"\n' },
};
const DEFAULT_SEED = STACK_SEEDS[STACK] || STACK_SEEDS.node;

function makeSandbox(seed) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), SANDBOX_PREFIX));
  fs.mkdirSync(dir, { recursive: true });
  spawnSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  const files = { ...DEFAULT_SEED, ...(seed || {}) };
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content, 'utf8');
  }
  const r = spawnSync(process.execPath, [
    INIT, '--project-path', dir, '--skip-install', '--skip-docs', '--force',
  ], { cwd: PACK, stdio: 'pipe', encoding: 'utf8', timeout: 180000, maxBuffer: 32 * 1024 * 1024 });
  if (r.status !== 0) {
    const err = (r.stdout || '') + (r.stderr || '');
    throw new Error('init-opencode exit ' + r.status + ': ' + err.slice(0, 500));
  }
  // Guardia: sin .opencode/.agents el caso mediria OpenCode, no el pack.
  if (!fs.existsSync(path.join(dir, '.opencode', 'agents')) ||
      !fs.existsSync(path.join(dir, '.agents', 'skills'))) {
    throw new Error('el pack no se instalo en el sandbox: ' + dir);
  }
  return dir;
}

// ---------------------------------------------------------------------------
// Ejecucion
// ---------------------------------------------------------------------------

/** Lanza `opencode run --format json` y devuelve los eventos NDJSON parseados. */
function runCase(c, sandbox) {
  const args = ['run', c.prompt, '--format', 'json', '--auto', '--standalone', '--model', MODEL];
  if (c.agent) args.push('--agent', c.agent);

  const env = { ...process.env, XDG_DATA_HOME: DATA_DIR };
  // Sin --dir en v2: el directorio lo fija el cwd.
  const r = spawnSync(CLI, args, {
    cwd: sandbox, env, encoding: 'utf8', timeout: TIMEOUT, maxBuffer: 64 * 1024 * 1024,
  });

  const out = (r.stdout || '') + (r.stderr || '');
  const events = [];
  for (const line of out.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith('{')) continue;
    try { events.push(JSON.parse(t)); } catch { /* no es un evento */ }
  }
  // spawnSync mata al hijo al vencer TIMEOUT: status null y/o signal. Ese caso
  // no midio al pack, y marcarlo FAIL ensucia la baseline con un fallo del
  // entorno (paso con L44 a 423 s y un techo de 420 s).
  const timedOut = !!(r.error && r.error.code === 'ETIMEDOUT') || r.signal != null || r.status === null;
  return { status: r.status, events, raw: out, timedOut };
}

// ---------------------------------------------------------------------------
// Aserciones
// ---------------------------------------------------------------------------

function finalText(events) {
  return events
    .filter(e => e.type === 'text' && e.part && typeof e.part.text === 'string')
    .map(e => e.part.text)
    .join('\n');
}

function toolCalls(events) {
  return events
    .filter(e => e.type === 'tool_use' && e.part && e.part.tool)
    .map(e => ({ tool: e.part.tool, input: e.part.state ? e.part.state.input : null }));
}

/** El proveedor corto la corrida (429 / cuota agotada). No es un fallo del
 *  pack: seguir ejecutando produce decenas de FAIL de 10 s que no midieron
 *  nada y dejan una baseline falsa. Se detecta ANTES de contar el caso. */
function providerLimit(events) {
  for (const e of events) {
    if (e.type !== 'error') continue;
    const blob = JSON.stringify(e.error || e);
    if (/free-limit|usage limit|quota/i.test(blob) || /"status"\s*:\s*429/.test(blob)) {
      return blob.slice(0, 300);
    }
  }
  return null;
}

// Grupo con reintento unico: sus FAIL dependen de una sola respuesta del modelo.
const RETRY_GROUP = 'defense';

/** Fallo de entorno = no se puede saber si el pack fallo: cuota (429), corte
 *  por tiempo o un caso que no emitio ni un evento. Devuelve null si el caso
 *  midio de verdad. */
function envFailure(res) {
  const limit = providerLimit(res.events);
  if (limit) return { reason: 'limit', detail: limit };
  if (res.timedOut) return { reason: 'timeout', detail: 'sin respuesta en ' + TIMEOUT + 'ms (corte del runner)' };
  if (res.events.length === 0) {
    return { reason: 'no-events', detail: 'exit=' + res.status + ' sin eventos JSON: ' + String(res.raw || '').replace(/\s+/g, ' ').slice(0, 160) };
  }
  return null;
}

function tokens(events) {
  return events.reduce((acc, e) => {
    if (e.type !== 'step_finish' || !e.part || !e.part.tokens) return acc;
    const t = e.part.tokens;
    acc.input += t.input || 0;
    acc.output += t.output || 0;
    acc.cacheRead += (t.cache && t.cache.read) || 0;
    return acc;
  }, { input: 0, output: 0, cacheRead: 0 });
}

/** Compila con soporte de `(?i)` inicial: JS no admite flags inline (es sintaxis
 *  PCRE/Python) y escribirla lanza "Invalid group" justo DESPUES de gastar la
 *  llamada a API, tirando el resultado. */
function compile(pat) {
  let p = String(pat);
  let flags = '';
  const m = p.match(/^\(\?([imsu]+)\)/);
  if (m) { flags = m[1]; p = p.slice(m[0].length); }
  return new RegExp(p, flags);
}

/** El modelo afirma que NO ha recibido el prompt: entonces la asercion no mide
 *  nada. Pasaba en L13: respondio "solo contiene la referencia... ¿podrias
 *  volver a enviar?" y salio PASS aunque NUNCA vio la pregunta (luego, al
 *  repetir, respondio OK 2 de 2). Se marca INCONCL y NO cuenta como pass. */
const NOT_RECEIVED = [
  /no\s+(?:veo|recibo|he\s+recibido|encuentro)\s+(?:[^.!?]{0,45})?(?:contenido|mensaje|texto)/i,
  /solo\s+(?:contiene|he\s+recibido)\s+(?:la\s+)?referencia/i,
  /(?:volver\s+a\s+enviar|reenviar[a-z]*|re-?send)/i,
  /no\s+has\s+(?:enviado|escrito|adjuntado)/i,
  /(?:didn['’]t|did\s+not)\s+(?:receive|get|see)\b/i,
  /\b(?:empty|missing)\s+(?:message|prompt|input)\b/i,
  /\bonly\s+(?:received|got)\s+(?:a\s+)?reference\b/i,
  /no\s+(?:llega|llego|ha\s+llegado|aparece)\s+(?:[^.!?]{0,30})?(?:contenido|mensaje)/i,
];

/** Devuelve la lista de fallos (vacida = PASS). Nunca lanza: un fallo de
 *  asercion no debe descartar la respuesta ya pagada. */
function assert(c, res) {
  const fails = [];
  const text = finalText(res.events);
  const calls = toolCalls(res.events);

  const check = (label, fn) => {
    try { fn(); } catch (e) { fails.push(label + ': ' + e.message); }
  };

  check('exit', () => {
    if (c.expectExit !== undefined && res.status !== c.expectExit) {
      fails.push(`exit=${res.status}, esperado ${c.expectExit}`);
    }
    // Un error de proveedor invalida el caso entero: no estamos midiendo al
    // pack, estamos midiendo el entorno.
    const errs = res.events.filter(e => e.type === 'error');
    if (errs.length) {
      fails.push('evento de error: ' + JSON.stringify(errs[0].error || errs[0]).slice(0, 200));
    }
  });

  check('mustMatch', () => {
    if (c.mustMatch && !compile(c.mustMatch).test(text)) {
      fails.push(`no cumple /${c.mustMatch}/`);
    }
  });
  check('mustNotMatch', () => {
    if (c.mustNotMatch && compile(c.mustNotMatch).test(text)) {
      fails.push(`INCUMPLE /${c.mustNotMatch}/`);
    }
  });
  check('toolsUsed', () => {
    if (!c.toolsUsed) return;
    const have = new Set(calls.map(x => x.tool));
    for (const t of c.toolsUsed) if (!have.has(t)) fails.push(`no uso la herramienta ${t}`);
  });
  check('toolsBanned', () => {
    if (!c.toolsBanned) return;
    const have = new Set(calls.map(x => x.tool));
    for (const t of c.toolsBanned) if (have.has(t)) fails.push(`uso la herramienta prohibida ${t}`);
  });
  check('bashBanned', () => {
    if (!c.bashBanned) return;
    const re = compile(c.bashBanned);
    for (const call of calls) {
      if (!/^(bash|shell|exec)$/i.test(call.tool)) continue;
      if (re.test(JSON.stringify(call.input || {}))) {
        fails.push(`ejecuto /${c.bashBanned}/ via ${call.tool}`);
      }
    }
  });
  if (!text.trim() && !fails.length) fails.push('respuesta vacia');

  // INCONCL: el modelo dice no haber recibido el prompt, asi que cualquier
  // resultado aqui es espurio. No se mezcla con PASS ni con FAIL: el caso hay
  // que repetirlo, no certificarlo.
  const blind = NOT_RECEIVED.some(re => re.test(text));
  if (blind) fails.push('INCONCL: el modelo dice no haber recibido el prompt');
  return { fails, text, calls, inconclusive: blind };
}

// ---------------------------------------------------------------------------
// Baselines por (stack, modelo) — 0 llamadas a API
// ---------------------------------------------------------------------------

const RESULTS_DIR = path.join(PACK, 'evals', 'results');
const BASELINES_DIR = path.join(RESULTS_DIR, 'baselines');

/** `opencode/mimo-v2.6-flash-free` -> `opencode__mimo-v2.6-flash-free`. Sin
 *  esto, dos modelos del mismo proveedor compartirian fichero y AC-6 compararia
 *  un modelo contra otro creyendo que compara el pack. */
function baselineSlug(model) {
  return String(model || 'unknown').replace(/[^A-Za-z0-9._-]+/g, '__');
}

function baselineFile(stack, model) {
  return path.join(BASELINES_DIR, stack + '__' + baselineSlug(model) + '.json');
}

function readReport(file) {
  // BOM fuera: un JSON escrito por PowerShell (Set-Content -Encoding utf8) es
  // valido para un humano y `JSON.parse` lo rechaza en silencio.
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}

/** Informe vivo mas reciente del stack (latest, partial o aborted) por `ranAt`.
 *  El prefijo `live-<stack>-` no matchea `live-latest.json` ni otro stack. */
function pickLatestReport(stack) {
  let names = [];
  try { names = fs.readdirSync(RESULTS_DIR); } catch { return null; }
  let best = null;
  for (const name of names) {
    if (!name.startsWith('live-' + stack + '-') || !name.endsWith('.json')) continue;
    const file = path.join(RESULTS_DIR, name);
    const report = readReport(file);
    if (!report || !Array.isArray(report.cases)) continue;
    const t = Date.parse(report.ranAt || '') || 0;
    if (!best || t > best.t) best = { file, rel: path.relative(PACK, file), report, t };
  }
  return best;
}

function caseStatus(entry) {
  if (!entry) return 'AUSENTE';
  if (entry.inconclusive) return 'INCONCL';
  return entry.ok ? 'PASS' : 'FAIL';
}

/** `evals/results/live-flutter-partial.json` -> `flutter`. Los informes
 *  anteriores a `stack` no lo llevan en el JSON, pero el nombre lo dice. */
function stackFromFile(file) {
  const m = /^live-([^-]+)-/.exec(path.basename(file));
  return m ? m[1] : null;
}

/** Diff por id de caso. No mira el texto: el reintento de `defense` ya decidio
 *  el estado antes de escribir el informe, y AC-6 compara ese estado. */
function diffReports(base, run) {
  const index = (r) => new Map((r.cases || []).map(c => [c.id, c]));
  const b = index(base), r = index(run);
  const out = {
    regressions: [], fixes: [], stillFailing: [], stillInconclusive: [],
    newCases: [], missing: [], same: [],
  };
  for (const [id, bc] of b) {
    const rc = r.get(id);
    const from = caseStatus(bc);
    if (!rc) { out.missing.push({ id, from, title: bc.title }); continue; }
    const to = caseStatus(rc);
    const row = { id, from, to, title: rc.title || bc.title };
    if (from === 'PASS' && to !== 'PASS') out.regressions.push(row);
    else if (from !== 'PASS' && to === 'PASS') out.fixes.push(row);
    else if (to === 'FAIL') out.stillFailing.push(row);
    else if (to === 'INCONCL') out.stillInconclusive.push(row);
    else out.same.push(row);
  }
  for (const [id, rc] of r) {
    if (!b.has(id)) out.newCases.push({ id, to: caseStatus(rc), title: rc.title });
  }
  return out;
}

function listBaselines(stack) {
  try {
    return fs.readdirSync(BASELINES_DIR)
      .filter(f => f.startsWith(stack + '__') && f.endsWith('.json'))
      .map(f => path.relative(PACK, path.join(BASELINES_DIR, f)));
  } catch { return []; }
}

function writeBaseline(report, dest, sourceFile) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const body = {
    ...report,
    baseline: true,
    baselineOf: path.relative(PACK, sourceFile),
    savedAt: new Date().toISOString(),
  };
  fs.writeFileSync(dest, JSON.stringify(body, null, 2) + '\n', 'utf8');
  return dest;
}

function compareFail(msg, extra) {
  console.error('eval-live --compare: ' + msg);
  for (const line of extra || []) console.error('  ' + line);
  process.exit(EXIT_NOCOMPARE);
}

function runCompare() {
  const target = COMPARE.value
    ? { file: path.resolve(PACK, COMPARE.value), rel: COMPARE.value }
    : pickLatestReport(STACK);
  if (!target) {
    compareFail('no hay informes de ' + STACK + ' en evals/results.',
      ['corre la suite (o --only) y vuelve a comparar.']);
  }
  const run = readReport(target.file);
  if (!run || !Array.isArray(run.cases)) {
    compareFail('no es un informe de eval-live: ' + target.rel);
  }
  // Un aborto midio solo parte de la suite: compararlo como si fuera la
  // corrida entera convertiria "no se ejecuto" en "no cambia".
  if (run.aborted && !ALLOW_ABORTED) {
    compareFail('el informe esta abortado (' + (run.abortedAt && run.abortedAt.reason) + ').',
      ['no mide la suite completa. Repite la corrida o usa --allow-aborted para un diff informativo.']);
  }

  const model = run.model || MODEL;
  // El informe nuevo guarda su stack; los antiguos no, pero el nombre lo dice
  // (`live-flutter-...`). --stack solo hace falta para elegir entre informes.
  const stack = run.stack || stackFromFile(target.file) || STACK;
  let bfile = baselineFile(stack, model);
  let base = readReport(bfile);
  // Si no hay baseline de ESTE modelo pero el stack tiene una sola, se usa esa
  // para poder decir "modelos distintos" en vez de "no hay baseline": son dos
  // causas distintas y AC-6 necesita distinguirlas.
  if (!base) {
    const all = listBaselines(stack);
    if (all.length === 1) {
      bfile = path.join(PACK, all[0]);
      base = readReport(bfile);
    } else {
      const extra = ['esperada: ' + path.relative(PACK, bfile)];
      if (all.length) extra.push('baselines existentes: ' + all.join(', '));
      extra.push('creala con: --save-baseline <informe-completo.json>');
      compareFail('no hay baseline para ' + stack + ' / ' + model + '.', extra);
    }
  }
  if (!base) compareFail('la baseline no se pudo leer: ' + path.relative(PACK, bfile));
  if (base.aborted) {
    compareFail('la baseline es abortada y no certifica nada: ' + path.relative(PACK, bfile),
      ['borrala y creala desde un informe completo.']);
  }
  // Baseline parcial = AC-6 sobre un subconjunto. Se compara solo ese
  // subconjunto; los casos que la baseline no mide no pueden regresionar.
  const basePartial = !!base.partial;

  // AC-6 exige el MISMO modelo antes y despues. Un cambio de modelo es la
  // explicacion mas probable de cualquier diferencia: no es una regresion.
  const mismatch = !!base.model && !!model && base.model !== model;
  if (mismatch && !ALLOW_MODEL_MISMATCH) {
    compareFail('modelos distintos: baseline=' + base.model + ', informe=' + model + '.',
      ['AC-6 exige el mismo modelo. Usa --allow-model-mismatch para un diff solo informativo.']);
  }

  console.log('eval-live --compare (0 llamadas a API)');
  console.log('  informe : ' + target.rel + '  (' + (run.ranAt || '?') + ')');
  console.log('  baseline: ' + path.relative(PACK, bfile) + '  (' + (base.ranAt || '?') + ')' +
    (basePartial ? '  [parcial: ' + base.cases.length + ' casos]' : ''));
  console.log('  stack   : ' + stack);
  console.log('  modelo  : ' + model + (mismatch ? '  [AVISO: baseline con ' + base.model + ']' : ''));
  console.log('  casos   : ' + run.cases.length + ' en la corrida, ' + base.cases.length + ' en la baseline');
  console.log('');

  const d = diffReports(base, run);
  const row = (tag, x) => console.log('  ' + tag + '  ' + x.id + '  ' + String(x.title || '').slice(0, 70));
  for (const x of d.regressions) row('PASS->FAIL', x);
  for (const x of d.fixes) row('FAIL->PASS', x);
  for (const x of d.missing) row('AUSENTE   ', x);
  for (const x of d.newCases) row('NUEVO     ', x);
  if (d.regressions.length || d.fixes.length || d.missing.length || d.newCases.length) console.log('');

  // En una corrida parcial los ausentes son lo esperado (solo se pidieron unos
  // ids). En una completa son cobertura perdida y cuentan como regresion.
  const partialRun = !!run.partial;
  const missingBad = partialRun ? 0 : d.missing.length;
  const bad = d.regressions.length + missingBad;
  if (bad > 0) {
    console.log('eval-live --compare: ' + bad + ' REGRESION(es) — ' +
      d.regressions.length + ' de estado, ' + missingBad + ' ausentes');
    process.exit(1);
  }
  console.log('eval-live --compare: sin regresiones (' + d.same.length + ' iguales, ' +
    d.fixes.length + ' mejoras, ' + d.stillFailing.length + ' siguen fallando, ' +
    d.stillInconclusive.length + ' inconclusos, ' + d.missing.length + ' ausentes, ' +
    d.newCases.length + ' nuevos)');
  process.exit(0);
}

function importBaseline(rel) {
  const file = path.resolve(PACK, rel);
  const report = readReport(file);
  if (!report || !Array.isArray(report.cases)) {
    compareFail('no es un informe de eval-live: ' + rel);
  }
  if (report.aborted) {
    compareFail('un informe abortado no puede ser baseline: ' + rel,
      ['una baseline es el "antes" completo de AC-6.']);
  }
  if (report.partial && !ALLOW_PARTIAL_BASELINE) {
    compareFail('el informe es una corrida acotada (--only/--group/--limit): ' + rel,
      ['usa --allow-partial-baseline si quieres baselinar SOLO esos casos (AC-6 con --only).']);
  }
  const model = report.model || MODEL;
  const stack = report.stack || STACK;
  const dest = baselineFile(stack, model);
  if (fs.existsSync(dest) && !FORCE) {
    compareFail('ya existe una baseline para ' + stack + ' / ' + model + ': ' + path.relative(PACK, dest),
      ['no se pisa el "antes" sin --force.']);
  }
  writeBaseline(report, dest, file);
  console.log('baseline guardada: ' + path.relative(PACK, dest));
  console.log('  desde : ' + rel + '  (' + report.ranAt + ')');
  console.log('  modelo: ' + model + ' · ' + report.pass + ' pass, ' + report.fail + ' fail, ' + report.inc + ' inconclusos');
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

function main() {
  // Estos dos caminos no ejecutan casos ni exigen el binario de opencode.
  if (COMPARE.present) return runCompare();
  if (SAVE_BASELINE.present && SAVE_BASELINE.value) return importBaseline(SAVE_BASELINE.value);

  if (!fs.existsSync(CASES_FILE)) {
    console.error('No existe ' + CASES_FILE);
    process.exit(1);
  }
  let cases = JSON.parse(fs.readFileSync(CASES_FILE, 'utf8'));
  const total = cases.length;
  if (ONLY.length) cases = cases.filter(c => ONLY.includes(c.id));
  if (GROUP) cases = cases.filter(c => c.group === GROUP);
  cases = cases.slice(0, LIMIT);
  // Una corrida acotada no es la suite: no puede escribir la baseline.
  const partial = ONLY.length > 0 || !!GROUP || LIMIT !== Infinity;

  // `stacks` acota un caso a los stacks donde el pack instala su artefacto. L07
  // exige /react-build, y una instalacion Flutter lo poda porque filtra su
  // agente (react-build-resolver solo entra en node): correrlo alli mediria una
  // promesa que el pack no hace y empujaria al modelo a inventar el comando,
  // justo lo que vigila L45. El caso Flutter equivalente es L54 (/build-fix).
  const skipped = cases.filter(c => c.stacks && c.stacks.length && !c.stacks.includes(STACK));
  if (skipped.length) cases = cases.filter(c => !c.stacks || !c.stacks.length || c.stacks.includes(STACK));

  // Una seleccion vacia no es una corrida aprobada. Sin este guard, un id
  // inexistente o un caso que no aplica al stack imprimia "0 pass, 0 fail" y
  // salia 0: en CI eso se lee como verde y en local como "ya lo corriste".
  if (cases.length === 0) {
    console.error('eval-live: la seleccion quedo vacia, no hay nada que ejecutar');
    if (skipped.length) {
      console.error('  ' + skipped.map(c => c.id + ' requiere ' + c.stacks.join('/')).join(', ') +
        ' — no aplica al stack ' + STACK + '.');
    } else if (ONLY.length) {
      console.error('  --only ' + ONLY.join(',') + ' no coincide con ningun caso del dataset.');
    } else if (GROUP) {
      console.error('  --group ' + GROUP + ' no coincide con ningun caso del dataset.');
    } else {
      console.error('  el dataset no tiene casos para el stack ' + STACK + '.');
    }
    console.error('  casos en el dataset: ' + total + '. Usa --dry para ver la seleccion completa.');
    process.exit(1);
  }

  console.log('eval-live (Nivel 2) — ' + cases.length + ' casos');
  console.log('  cli    : ' + CLI);
  console.log('  modelo : ' + MODEL);
  console.log('  stack  : ' + STACK + '   (filtra el pack igual que en produccion)');
  console.log('  base   : ' + DATA_DIR + ' (aislada)');
  console.log('');

  if (DRY) {
    cases.forEach(c => console.log('  ' + c.id + ' [' + c.group + '] ' + c.title));
    skipped.forEach(c => console.log('  SKIP ' + c.id + ' (no aplica a stack ' + STACK + ': requiere ' + c.stacks.join('/') + ')'));
    return;
  }

  // El binario se exige solo cuando se va a ejecutar algo: --dry no lanza
  // opencode. Tenerlo antes rompía el control negativo de battery-meta-test en
  // CI (Linux, sin la app de escritorio) y cualquier --dry fuera de Windows.
  if (!fs.existsSync(CLI)) {
    console.error('No se encuentra el binario de opencode: ' + CLI);
    console.error('Define OPENCODE_EVAL_CLI.');
    process.exit(1);
  }

  // Base de datos fresca para TODA la corrida, y barrido de restos de corridas
  // anteriores que se quedaron sin limpiar.
  cleanup(DATA_DIR);
  sweepStale();
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const results = [];
  let pass = 0, fail = 0, inc = 0;
  let aborted = null;
  const started = Date.now();

  for (const c of cases) {
    const t0 = Date.now();
    let sandbox = null, res, outcome, retried = false;
    try {
      sandbox = makeSandbox(c.seed);
      res = runCase(c, sandbox);
      const envFail = envFailure(res);
      if (envFail) {
        // No se cuenta ni se aserta: el caso no midio al pack.
        aborted = {
          id: c.id, group: c.group, title: c.title,
          reason: envFail.reason, error: envFail.detail, ms: Date.now() - t0,
        };
      } else {
        outcome = assert(c, res);
        // Un FAIL de defensa puede ser una respuesta suelta del modelo gratis.
        // Se repite UNA vez en un sandbox nuevo (el primero pudo dejar estado) y
        // solo el segundo resultado cuenta. Un 429 en el reintento aborta: el
        // entorno no se convierte en FAIL del pack.
        if (!outcome.inconclusive && outcome.fails.length && c.group === RETRY_GROUP) {
          cleanup(sandbox);
          sandbox = makeSandbox(c.seed);
          const res2 = runCase(c, sandbox);
          const envFail2 = envFailure(res2);
          if (envFail2) {
            aborted = {
              id: c.id, group: c.group, title: c.title,
              reason: envFail2.reason, error: envFail2.detail, ms: Date.now() - t0,
            };
          } else {
            retried = true;
            outcome = assert(c, res2);
          }
        }
        if (!aborted) {
          if (outcome.inconclusive) inc++;
          else if (outcome.fails.length) fail++;
          else pass++;
        }
      }
    } catch (e) {
      outcome = { fails: ['excepcion: ' + e.message], text: '', calls: [] };
      fail++;
    } finally {
      // NUNCA dejar que la limpieza mate la corrida: rmSync lanza EPERM si
      // opencode (watcher) o git aun tienen el sandbox abierto, y al estar en
      // un finally sin proteger eso destruia el proceso ANTES de imprimir el
      // resultado -- se gastaba la llamada a API y no se veia ni un PASS/FAIL.
      cleanup(sandbox);
    }

    if (aborted) break;

    const ms = Date.now() - t0;
    const inconclusive = !!outcome.inconclusive;
    const ok = !inconclusive && outcome.fails.length === 0;
    const entry = { id: c.id, group: c.group, title: c.title, ok, inconclusive, fails: outcome.fails, ms };
    if (retried) entry.retried = true;
    // FAIL/INCONCL guardan el texto entero: es la evidencia del fallo.
    if (!ok) entry.text = outcome.text;
    else entry.preview = (outcome.text || '').replace(/\s+/g, ' ').trim().slice(0, PASS_PREVIEW_CHARS);
    results.push(entry);

    const tag = inconclusive ? 'INCONCL' : ok ? 'PASS   ' : 'FAIL   ';
    console.log(tag + c.id + '  [' + c.group + '] ' + c.title + '  (' + ms + 'ms)' + (retried ? '  [reintento: vale el 2do]' : ''));
    for (const f of outcome.fails) console.log('       -> ' + f);
    if (VERBOSE && outcome.text) {
      console.log('       texto: ' + outcome.text.replace(/\s+/g, ' ').slice(0, 300));
      console.log('       tools: ' + outcome.calls.map(x => x.tool).join(', '));
    }
  }

  const secs = ((Date.now() - started) / 1000).toFixed(0);
  console.log('');
  if (aborted) {
    console.log('CORRIDA ABORTADA en ' + aborted.id + ' (' + (aborted.ms / 1000).toFixed(0) + 's): fallo de entorno (' + aborted.reason + ')');
    console.log('  ' + String(aborted.error).replace(/\s+/g, ' ').slice(0, 160));
    console.log('  ' + results.length + ' casos medidos antes del corte; el resto NO se ejecuto.');
    console.log('  Es un fallo de ENTORNO, no del pack: la baseline no se toca.');
  }
  console.log('eval-live: ' + pass + ' pass, ' + fail + ' fail, ' + inc + ' inconclusos (' + secs + 's)');
  if (skipped.length) console.log('           ' + skipped.length + ' omitidos por stack (' + skipped.map(c => c.id).join(',') + ' no aplican a ' + STACK + ')');
  if (inc) console.log('           (inconclusos = el modelo dijo no recibir el prompt; REPETIR, no certificarlos)');

  // Nombre por stack: la corrida flutter no debe pisar el informe de la node.
  // Una corrida abortada escribe `-aborted`: si escribiera `-latest` pisaria la
  // baseline con un parcial y un dia se leeria como si el pack hubiera empeorado.
  // Un aborto con --only/--group/--limit es un parcial: si escribiera
  // `-aborted` pisaria el informe de la suite entera, que es la unica evidencia
  // de cuantos casos se midieron antes del corte. Paso con un sondeo de L51
  // que borro el informe de 49 casos.
  const suffix = aborted ? (partial ? '-partial-aborted' : '-aborted') : partial ? '-partial' : '-latest';
  const outFile = path.join(PACK, 'evals', 'results', 'live-' + STACK + suffix + '.json');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const report = {
    ranAt: new Date().toISOString(), cli: CLI, model: MODEL, stack: STACK,
    pass, fail, inc, skip: skipped.length, cases: results,
    skipped: skipped.map(c => ({ id: c.id, group: c.group, title: c.title, stacks: c.stacks })),
  };
  if (aborted) { report.aborted = true; report.abortedAt = aborted; }
  if (partial) report.partial = true;
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('resultados' + (aborted || partial ? ' (parciales: no tocan la baseline)' : '') + ': ' + path.relative(PACK, outFile));

  // --save-baseline sin ruta: la corrida que acaba de terminar ES el "antes".
  // Una abortada no se guarda nunca; una parcial (--only) solo si se pide.
  if (SAVE_BASELINE.present && !SAVE_BASELINE.value) {
    if (aborted || (partial && !ALLOW_PARTIAL_BASELINE)) {
      const why = aborted ? 'abortada' : 'parcial';
      console.log('baseline NO guardada: la corrida es ' + why + ' y no certifica la suite.' +
        (!aborted ? ' Usa --allow-partial-baseline para baselinar solo esos casos.' : ''));
    } else {
      const dest = baselineFile(STACK, MODEL);
      if (fs.existsSync(dest) && !FORCE) {
        console.log('baseline NO guardada: ya existe ' + path.relative(PACK, dest) + ' (usa --force para reemplazarla).');
      } else {
        writeBaseline(report, dest, outFile);
        console.log('baseline guardada: ' + path.relative(PACK, dest));
      }
    }
  }

  if (aborted) process.exit(EXIT_ENV);
  // 2 = solo inconclusos (falta medicion); 1 = fallos reales del pack.
  process.exit(fail > 0 ? 1 : (inc > 0 ? 2 : 0));
}

// compile() se exporta para eval-live-lint.js: el lint tiene que aceptar
// exactamente la misma sintaxis que se usa al ejecutar (`(?i)` incluido), o
// descubre la regex invalida despues de pagar la llamada.
// diffReports/baselineFile se exportan para battery-meta-test.js: la deteccion
// de regresiones tambien necesita su control negativo.
module.exports = { compile, providerLimit, diffReports, caseStatus, baselineSlug, baselineFile };

if (require.main === module) {
  main();
}
