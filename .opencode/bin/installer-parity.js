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
 *   El perfil `merge` arranca con un opencode.json propio para comparar la
 *   fusion conservadora, no solo la instalacion limpia:
 *     - mismo conjunto de rutas (archivos y enlaces)
 *     - mismo contenido, byte a byte
 *     - enlaces (junction en Windows) con el mismo destino relativo
 *   Unica excepcion: opencode.json se compara como JSON, no como bytes. Cada
 *   runtime lo serializa distinto (2 espacios + LF en Node, 4 + CRLF en
 *   ConvertTo-Json) y el contenido es lo que importa. El JSON se parsea tal
 *   cual sale del instalador: un BOM no tolera, porque counts.js y opencode lo
 *   leen con JSON.parse y el BOM ya rompio una instalacion.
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

const PROFILES = [
  { name: 'flutter', marker: 'pubspec.yaml', body: 'name: demo\n' },
  // package.json tiene que ser JSON valido: Node 24 aborta el script del
  // instalador si el package.json padre no parsea (ERR_INVALID_PACKAGE_CONFIG).
  { name: 'node', marker: 'package.json', body: '{ "name": "demo" }\n' },
  // Proyecto que YA tenia opencode.json: aqui se compara la fusion, no la
  // instalacion limpia. El pack tiene que conservar theme y el MCP propio, y
  // sumar los del perfil (context7 + LSP del stack) sin pisar nada.
  {
    name: 'merge',
    marker: 'pubspec.yaml',
    body: 'name: demo\n',
    files: {
      'opencode.json': JSON.stringify({
        theme: 'mi-tema',
        mcp: { servers: { propio: { type: 'local', command: ['npx', '-y', 'mi-mcp@1.0.0'] } } },
      }, null, 2) + '\n',
    },
  },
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

/** Destino de un enlace, relativo al proyecto y sin el prefijo \\?\ de NTFS. */
function linkTarget(root, linkAbs) {
  let t = fs.readlinkSync(linkAbs);
  if (process.platform === 'win32' && t.startsWith('\\\\?\\')) t = t.slice(4);
  const abs = path.resolve(path.dirname(linkAbs), t);
  const r = rel(path.relative(root, abs));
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

  try {
    runNodeInstaller(dirNode);
  } catch (e) {
    bad('init-opencode.js fallo (exit ' + e.status + ')');
    return;
  }
  try {
    runPs1Installer(dirPs1);
  } catch (e) {
    bad('init-opencode.ps1 fallo (exit ' + e.status + ')');
    return;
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
  if (onlyNodeLinks.length || onlyPs1Links.length || linkBad.length) {
    bad('enlaces distintos: ' + [...onlyNodeLinks, ...onlyPs1Links, ...linkBad].slice(0, SHOWN).join(' | '));
  } else {
    ok('mismos enlaces: ' + a.links.size + ' (' + [...a.links.keys()].join(', ') + ')');
  }

  const shared = [...a.files].filter((k) => b.files.has(k)).sort();
  let byteBad = 0;
  let jsonOk = 0;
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
  else bad('opencode.json distinto: ' + jsonDiffs.slice(0, SHOWN).join(' | '));

  // Equivalencia sola no basta: si los dos instaladores borraran la config del
  // proyecto, tambien serian "iguales". En el perfil merge se exige ademas que
  // sobreviva lo que el proyecto ya tenia.
  if (profile.files && profile.files['opencode.json']) {
    const before = JSON.parse(profile.files['opencode.json']);
    const lost = [];
    for (const [dir, who] of [[dirNode, 'Node'], [dirPs1, '.ps1']]) {
      const after = JSON.parse(fs.readFileSync(path.join(dir, 'opencode.json'), 'utf8'));
      for (const k of Object.keys(before)) if (!(k in after)) lost.push(who + ': ' + k);
      for (const n of Object.keys((before.mcp && before.mcp.servers) || {})) {
        if (!(after.mcp && after.mcp.servers && n in after.mcp.servers)) lost.push(who + ': mcp.' + n);
      }
    }
    if (lost.length) bad('se perdio config del proyecto: ' + lost.join(', '));
    else ok('conserva la config del proyecto (theme + MCP propio) en los dos');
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
