#!/usr/bin/env node
/**
 * installer-parity.js - los dos instaladores dejan el MISMO arbol
 *
 * WHY THIS EXISTS
 *   README prometia que init-opencode.js y init-opencode.ps1 instalan
 *   exactamente lo mismo, y nada lo comprobaba. Al medirlo por primera vez
 *   divergian de verdad: el .ps1 copiaba la config completa del pack maestro
 *   (2 MCPs) mientras el Node aplicaba el perfil del proyecto (solo context7),
 *   y el .ps1 escribia opencode.json con BOM, que rompe el JSON.parse de
 *   counts.js. Los dos instaladores son caminos documentados de instalacion,
 *   asi que la divergencia es un bug de producto, no un detalle de formato.
 *
 * QUE COMPARA
 *   Instala el mismo perfil en dos proyectos limpios, uno con cada instalador,
 *   y compara los arboles completos (agents, commands, skills, docs, bin).
 *   Los perfiles `merge` y `merge-v1` arrancan con un opencode.json propio
 *   (forma V2 y forma V1 legada) para comparar la fusion conservadora, no solo
 *   la instalacion limpia:
 *     - mismo conjunto de rutas (archivos y enlaces)
 *     - mismo contenido, byte a byte
 *     - enlaces (junction en Windows) con el mismo destino relativo
 *
 *   El perfil `update` corre los DOS instaladores DOS veces sobre el mismo
 *   proyecto: la actualizacion (instalar encima de una instalacion previa) es
 *   el camino que mas se usa y el que mas puede romperse, porque la mayoria
 *   de las copias solo se ejecutan si el destino falta. Ahi la paridad se
 *   compara sobre el arbol final y ademas se exige que la segunda pasada no
 *   cambie nada (idempotencia), cosa que la paridad sola no detectaria: dos
 *   instaladores podrian ensuciar el arbol de la misma manera.
 *   Unica excepcion: opencode.json se compara como JSON, no como bytes. Cada
 *   runtime lo serializa distinto (2 espacios + LF en Node, 4 + CRLF en
 *   ConvertTo-Json) y el contenido es lo que importa. El JSON se parsea tal
 *   cual sale del instalador: un BOM no tolera, porque counts.js y opencode lo
 *   leen con JSON.parse y el BOM ya rompio una instalacion.
 *
 *   Ademas de comparar arboles se comprueba el CONTRATO DE EXIT: con un
 *   error de copia los dos tienen que salir 1. Arboles iguales no cubre eso;
 *   antes los dos salian 0 con "Errores: N" en pantalla y un wrapper (CI,
 *   bootstrap) leia una instalacion a medias como exito.
 *
 *   El .ps1 solo corre en Windows. En otro SO el test sale con SKIP y exit 0;
 *   el gate real es el job de Windows de la CI.
 *
 * Uso:
 *   node .opencode/bin/installer-parity.js
 *
 * Exit codes:
 *   0 = arboles iguales (o SKIP fuera de Windows)
 *   1 = al menos una diferencia (o un instalador fallo)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const PACK = path.resolve(__dirname, '..', '..');
const INIT_NODE = path.join(PACK, 'init-opencode.js');
const INIT_PS1 = path.join(PACK, 'init-opencode.ps1');
const WORK = path.join(os.tmpdir(), 'opencode', 'installer-parity');

const PROPIO = { type: 'local', command: ['mi-mcp'] };

/** Proyecto Flutter que ya trae su opencode.json: aqui se compara la fusion,
 *  no la instalacion limpia. El pack tiene que conservar lo del proyecto y
 *  sumar lo del perfil (context7 + LSP del stack) sin pisar nada. */
function mergeProfile(name, mcpSection) {
  return {
    name,
    marker: 'pubspec.yaml',
    body: 'name: demo\n',
    files: {
      'opencode.json': JSON.stringify({ theme: 'mi-tema', mcp: mcpSection }, null, 2) + '\n',
    },
  };
}

const PROFILES = [
  { name: 'flutter', marker: 'pubspec.yaml', body: 'name: demo\n' },
  // package.json tiene que ser JSON valido: Node 24 aborta el script del
  // instalador si el package.json padre no parsea (ERR_INVALID_PACKAGE_CONFIG).
  { name: 'node', marker: 'package.json', body: '{ "name": "demo" }\n' },
  // Forma V2 (la que genera el pack) y forma V1 legada, donde los MCP cuelgan
  // de `mcp` sin `mcp.servers`. Son dos ramas distintas de la fusion en los dos
  // instaladores.
  mergeProfile('merge', { servers: { propio: PROPIO } }),
  mergeProfile('merge-v1', { propio: PROPIO }),
  // Reinstalacion: `install: 2` corre el instalador dos veces sobre el mismo
  // proyecto y exige que la segunda pasada deje el arbol identico.
  { name: 'update', marker: 'package.json', body: '{ "name": "demo" }\n', install: 2 },
];

let fail = 0;

function ok(msg) {
  console.log('  PASS  ' + msg);
}

function bad(msg) {
  fail++;
  console.log('  FAIL  ' + msg);
}

function head(msg) {
  console.log('');
  console.log('=== ' + msg + ' ===');
}

/** Rutas relativas siempre con '/' para que el reporte sea comparable. */
function rel(p) {
  return p.split(path.sep).join('/');
}

function newProject(dir, profile) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, profile.marker), profile.body);
  for (const [rel, body] of Object.entries(profile.files || {})) {
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}

// --skip-install / -SkipInstall en los dos: la fase npm sale a la red y el
// pack no instala plugins npm, asi que no hay nada que comparar. Los docs SI
// se instalan: forman parte del arbol que promete la README.
function runNodeInstaller(project) {
  execFileSync(process.execPath, [
    INIT_NODE, '--project-path', project, '--skip-install', '--force',
  ], { cwd: PACK, stdio: 'pipe', encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

function runPs1Installer(project) {
  execFileSync('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', INIT_PS1,
    '-ProjectPath', project, '-SkipInstall', '-Force',
  ], { cwd: PACK, stdio: 'pipe', encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

/** Destino de un enlace, relativo al proyecto y sin el prefijo \\?\ de NTFS.
 *  En Windows se comparan rutas canonicas: el runner de CI usa el nombre corto
 *  (C:\\Users\\RUNNER~1\\...) mientras PowerShell guarda el largo
 *  (C:\\Users\\runneradmin\\...), y una resta sintactica daba ../../ hasta la
 *  raiz en vez del destino real. */
function linkTarget(root, linkAbs) {
  let t = fs.readlinkSync(linkAbs);
  if (process.platform === 'win32' && t.startsWith('\\\\?\\')) t = t.slice(4);
  const abs = path.resolve(path.dirname(linkAbs), t);
  const canon = (p) => { try { return fs.realpathSync.native(p); } catch { return p; } };
  const r = rel(path.relative(canon(root), canon(abs)));
  return process.platform === 'win32' ? r.toLowerCase() : r;
}

/** Arbol sin seguir enlaces: { files: Set<rel>, links: Map<rel, target> } */
function walk(root) {
  const files = new Set();
  const links = new Map();

  (function rec(dirRel) {
    const abs = dirRel ? path.join(root, dirRel) : root;
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      const r = rel(dirRel ? path.join(dirRel, e.name) : e.name);
      const st = fs.lstatSync(path.join(root, r));
      if (st.isSymbolicLink()) links.set(r, linkTarget(root, path.join(root, r)));
      else if (st.isDirectory()) rec(r);
      else if (st.isFile()) files.add(r);
    }
  })('');

  return { files, links };
}

/** Foto en memoria de un arbol, para compararlo con el disco mas tarde sin
 *  tener que copiarlo a otro directorio. */
function snapshot(root) {
  const { files, links } = walk(root);
  const bytes = new Map();
  for (const f of files) bytes.set(f, fs.readFileSync(path.join(root, f)));
  return { bytes, links };
}

/** Diferencias entre una foto y el arbol actual, como lineas de reporte. */
function snapshotDiff(snap, root) {
  const now = walk(root);
  const out = [];
  const gone = [...snap.bytes.keys()].filter((k) => !now.files.has(k));
  const added = [...now.files].filter((k) => !snap.bytes.has(k));
  if (gone.length) out.push('desaparecieron ' + gone.length + ': ' + gone.slice(0, SHOWN).join(', '));
  if (added.length) out.push('aparecieron ' + added.length + ': ' + added.slice(0, SHOWN).join(', '));

  const linkDiff = [];
  for (const [k, target] of snap.links) if (now.links.get(k) !== target) linkDiff.push(k);
  for (const k of now.links.keys()) if (!snap.links.has(k)) linkDiff.push(k);
  if (linkDiff.length) out.push('enlaces distintos: ' + linkDiff.slice(0, SHOWN).join(', '));

  const changed = [...snap.bytes].filter(([k, buf]) =>
    now.files.has(k) && !fs.readFileSync(path.join(root, k)).equals(buf)).map(([k]) => k);
  if (changed.length) out.push(changed.length + ' con contenido distinto: ' + changed.slice(0, SHOWN).join(', '));
  return out;
}

/** Diferencias entre dos valores JSON; la ruta se acumula para el reporte. */
function jsonDiff(a, b, at, out) {
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      out.push(at + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
    }
    return;
  }
  if (Array.isArray(a) !== Array.isArray(b)) {
    out.push(at + ': array vs objeto');
    return;
  }
  if (Array.isArray(a)) {
    if (a.length !== b.length) out.push(at + ': ' + a.length + ' vs ' + b.length + ' elementos');
    for (let i = 0; i < Math.min(a.length, b.length); i++) jsonDiff(a[i], b[i], at + '[' + i + ']', out);
    return;
  }
  for (const k of Object.keys(a)) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) out.push(at + '.' + k + ': falta en el .ps1');
    else jsonDiff(a[k], b[k], at + '.' + k, out);
  }
  for (const k of Object.keys(b)) {
    if (!Object.prototype.hasOwnProperty.call(a, k)) out.push(at + '.' + k + ': sobra en el .ps1');
  }
}

const SHOWN = 8;

function compareProfile(profile) {
  head(profile.name + ': init-opencode.js vs init-opencode.ps1');
  const dirNode = newProject(path.join(WORK, profile.name + '-node'), profile);
  const dirPs1 = newProject(path.join(WORK, profile.name + '-ps1'), profile);

  const passes = profile.install || 1;
  const sides = [
    { label: 'Node', file: 'init-opencode.js', install: runNodeInstaller, dir: dirNode },
    { label: '.ps1', file: 'init-opencode.ps1', install: runPs1Installer, dir: dirPs1 },
  ];
  for (const side of sides) {
    let first = null;
    for (let pass = 1; pass <= passes; pass++) {
      try {
        side.install(side.dir);
      } catch (e) {
        bad(side.file + ' fallo (exit ' + e.status + ') en la pasada ' + pass);
        return;
      }
      // Foto tras la primera pasada: la segunda tiene que dejar lo mismo.
      if (pass === 1 && passes > 1) first = snapshot(side.dir);
    }
    if (!first) continue;
    const d = snapshotDiff(first, side.dir);
    if (d.length) bad('reinstalar cambio el arbol (' + side.label + '): ' + d.join(' | '));
    else ok('reinstalar no cambia nada (' + side.label + '): mismas rutas, enlaces y contenido');
  }

  const a = walk(dirNode);
  const b = walk(dirPs1);

  const onlyNode = [...a.files].filter((k) => !b.files.has(k));
  const onlyPs1 = [...b.files].filter((k) => !a.files.has(k));
  if (onlyNode.length === 0 && onlyPs1.length === 0) {
    ok('mismas rutas de archivo: ' + a.files.size);
  } else {
    if (onlyNode.length) bad('solo en Node (' + onlyNode.length + '): ' + onlyNode.slice(0, SHOWN).join(', '));
    if (onlyPs1.length) bad('solo en .ps1 (' + onlyPs1.length + '): ' + onlyPs1.slice(0, SHOWN).join(', '));
  }

  const onlyNodeLinks = [...a.links.keys()].filter((k) => !b.links.has(k));
  const onlyPs1Links = [...b.links.keys()].filter((k) => !a.links.has(k));
  const linkBad = [];
  for (const [k, v] of a.links) {
    if (b.links.has(k) && b.links.get(k) !== v) linkBad.push(k + ': ' + v + ' != ' + b.links.get(k));
  }
  const legacy = [...new Set([...a.links.keys(), ...b.links.keys()])].filter((k) => k === '.opencode/agent' || k === '.opencode/skill' || k === '.opencode\\agent' || k === '.opencode\\skill');
  if (onlyNodeLinks.length || onlyPs1Links.length || linkBad.length) {
    bad('enlaces distintos: ' + [...onlyNodeLinks, ...onlyPs1Links, ...linkBad].slice(0, SHOWN).join(' | '));
  } else if (legacy.length > 0) {
    bad('junctions legacy presentes (deben estar ausentes): ' + legacy.join(', '));
  } else if (a.links.size !== 0 || b.links.size !== 0) {
    bad('se esperaban 0 enlaces/junctions, node=' + a.links.size + ' ps1=' + b.links.size);
  } else {
    ok('sin enlaces/junctions legacy (0), como se espera');
  }

  const shared = [...a.files].filter((k) => b.files.has(k)).sort();
  let byteBad = 0;
  let jsonOk = 0;
  let cfgs = [];
  const byteDiffs = [];
  const jsonDiffs = [];
  for (const k of shared) {
    const bufA = fs.readFileSync(path.join(dirNode, k));
    const bufB = fs.readFileSync(path.join(dirPs1, k));
    if (k === 'opencode.json') {
      let ja = null;
      let jb = null;
      try { ja = JSON.parse(bufA.toString('utf8')); } catch { /* se reporta abajo */ }
      try { jb = JSON.parse(bufB.toString('utf8')); } catch { /* idem */ }
      if (ja === null || jb === null) {
        byteDiffs.push(k + ': no parsea como JSON');
        continue;
      }
      cfgs = [ja, jb];
      const d = [];
      jsonDiff(ja, jb, 'opencode.json', d);
      if (d.length) jsonDiffs.push(...d);
      else jsonOk++;
      continue;
    }
    if (!bufA.equals(bufB)) {
      byteBad++;
      if (byteDiffs.length < SHOWN) byteDiffs.push(k);
    }
  }

  if (byteBad === 0) ok('contenido identico: ' + (shared.length - jsonOk) + ' archivos byte a byte + opencode.json como JSON');
  else bad(byteBad + ' archivos con contenido distinto: ' + byteDiffs.join(', '));

  if (jsonDiffs.length === 0) ok('opencode.json equivalente como JSON (formato distinto, mismo contenido)');
  else {
    bad('opencode.json distinto: ' + jsonDiffs.slice(0, SHOWN).join(' | '));
    // Sin las dos versiones el mensaje no dice POR QUE difieren (una clave de
    // mas, un valor distinto) y en CI no hay forma de abrir los temporales.
    if (cfgs.length === 2) {
      console.log('    node: ' + JSON.stringify(cfgs[0]).slice(0, 500));
      console.log('    ps1 : ' + JSON.stringify(cfgs[1]).slice(0, 500));
    }
  }

  // Equivalencia sola no basta: si los dos instaladores borraran la config del
  // proyecto, tambien serian "iguales". En el perfil merge se exige ademas que
  // sobreviva lo que el proyecto ya tenia (mismo parseo, sin releer el archivo).
  const fixture = (profile.files || {})['opencode.json'];
  if (fixture) {
    const before = JSON.parse(fixture);
    const lost = [];
    for (const [who, after] of [['Node', cfgs[0]], ['.ps1', cfgs[1]]]) {
      for (const k of Object.keys(before)) if (!after || !(k in after)) lost.push(who + ': ' + k);
      // MCP propios: forma V2 (mcp.servers.X) y forma V1 (mcp.X).
      const ownMcp = [
        ...Object.keys(before.mcp || {}).filter((k) => k !== 'servers'),
        ...Object.keys(before.mcp?.servers || {}),
      ];
      for (const n of ownMcp) {
        if (!after?.mcp?.[n] && !after?.mcp?.servers?.[n]) lost.push(who + ': mcp.' + n);
      }
    }
    if (lost.length) bad('se perdio config del proyecto: ' + lost.join(', '));
    else ok('conserva la config del proyecto (theme + MCP propio) en los dos');
  }
}

// El error se fuerza con `.agents` como ARCHIVO: el instalador intenta copiar
// la carpeta de skills encima y falla igual en los dos runtimes (EEXIST en
// Node, "Container cannot be copied onto existing leaf item" en PowerShell).
// Se comprueba solo el exit code: el mensaje y el conteo de errores pueden
// diferir sin que eso sea una divergencia.
function checkExitContract() {
  head('exit code: un error de copia tiene que salir 1');
  const dirNode = newProject(path.join(WORK, 'error-node'), { name: 'error', marker: 'package.json', body: '{ "name": "demo" }\n' });
  const dirPs1 = newProject(path.join(WORK, 'error-ps1'), { name: 'error', marker: 'package.json', body: '{ "name": "demo" }\n' });
  for (const d of [dirNode, dirPs1]) fs.writeFileSync(path.join(d, '.agents'), 'esto es un archivo, no un directorio\n');

  const runs = [
    ['init-opencode.js', () => runNodeInstaller(dirNode)],
    ['init-opencode.ps1', () => runPs1Installer(dirPs1)],
  ];
  for (const [who, install] of runs) {
    let status = 0;
    try { install(); } catch (e) { status = typeof e.status === 'number' ? e.status : -1; }
    if (status === 1) ok(who + ' sale 1 (se esperaba 1)');
    else bad(who + ' salio ' + status + ' con un error de copia (se esperaba 1)');
  }
}

function run() {
  console.log('Pack: ' + PACK);
  console.log('Work: ' + WORK);

  if (!fs.existsSync(INIT_NODE) || !fs.existsSync(INIT_PS1)) {
    bad('falta init-opencode.js o init-opencode.ps1');
    return;
  }

  if (process.platform !== 'win32') {
    console.log('');
    console.log('  SKIP  el instalador .ps1 solo corre en Windows; el gate es el job de Windows de la CI');
    return;
  }

  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });

  for (const p of PROFILES) {
    try {
      compareProfile(p);
    } catch (e) {
      bad('excepcion en ' + p.name + ': ' + String(e.message || e).split('\n')[0]);
    }
  }

  try {
    checkExitContract();
  } catch (e) {
    bad('excepcion en exit code: ' + String(e.message || e).split('\n')[0]);
  }

  console.log('');
  console.log('================================');
  if (fail > 0) {
    console.log('  PARITY TEST FAILED (' + fail + ' diferencias)');
  } else {
    console.log('  PARITY TEST PASSED');
    console.log('  los dos instaladores dejan el mismo arbol');
  }
  console.log('================================');
}

try {
  run();
} finally {
  try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* best effort */ }
}

process.exit(fail > 0 ? 1 : 0);
