#!/usr/bin/env node
/**
 * battery-meta-test.js - la bateria falla cuando tiene que fallar
 *
 * WHY THIS EXISTS
 *   Cada verificador de .opencode/bin nacio de un defecto real: R6 y R7 de 12
 *   enlaces muertos y 5 mojibake que nadie leia, W1 de comandos despachados a
 *   agentes inexistentes, E1 del auto-checkpoint que contradecia las conductas
 *   3 y 5. Pero nada comprobaba que el verificador SIGA detectando ese defecto.
 *   Un chequeo puede quedarse verde para siempre sin que el repo este bien:
 *   - la regla se relajo al refactorizarla (un `if` de mas y no mira nada), o
 *   - el chequeo se quedo sin sujeto (counts.js devolvia exit 0 cuando la
 *     lista de archivos salia vacia: un falso verde que no validaba nada).
 *
 *   Este test es el control negativo de la bateria: prueba la prueba.
 *
 * COMO
 *   Copia el pack a un temporal (sin .git ni node_modules) y, para cada
 *   verificador:
 *     1. corre el chequeo sobre la copia INTACTA -> tiene que salir 0;
 *     2. inyecta UN defecto de la clase que ese chequeo promete detectar;
 *     3. corre otra vez -> tiene que salir 1 Y nombrar el defecto.
 *
 *   El paso 1 no es relleno: sin control, un "sale 1" podria venir de la copia
 *   (un junction que no se recreo, un archivo que cpSync no trajo) y el test
 *   estaria aprobando por el motivo equivocado. Ademas se exige que el patron
 *   de fallo NO aparezca ya en el control, para que el patron no sea una regex
 *   que matchea cualquier salida.
 *
 *   La mutacion es una sola por verificador y de la clase que el archivo dice
 *   detectar, no un caso rebuscado: si la regla se rompe, es esta clase la que
 *   vuelve a pasar en silencio.
 *
 *   installer-test.js e installer-parity.js no entran aqui: ya traen sus
 *   propios controles negativos (T1/T6, contrato de exit, idempotencia) y
 *   correr los dos instaladores dos veces por caso costaria minutos. La copia
 *   de la bateria es esta; el pack instalado lo cubren esos dos.
 *
 * Uso:
 *   node .opencode/bin/battery-meta-test.js
 *
 * Exit codes:
 *   0 = cada verificador fallo con su defecto y paso sin el
 *   1 = algun verificador no detecto su defecto (o el control ya fallaba)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const PACK = path.resolve(__dirname, '..', '..');
const WORK = path.join(os.tmpdir(), 'opencode', 'battery-meta');

// Los dos enlaces de compatibilidad (opencode 1.17.x) estan en .gitignore
// porque git no guarda junctions de NTFS, y cpSync no los copia de forma
// fiable; se recrean en cada copia, igual que hace la CI antes de la bateria.
const JUNCTIONS = [
  ['.opencode/agent', '.opencode/agents'],
  ['.opencode/skill', '.agents/skills'],
];
const SKIP = new Set(['.git', 'node_modules', '.freebuff', '.opencode/agent', '.opencode/skill']);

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

function firstLine(s) {
  const line = String(s || '').split('\n').map((l) => l.trim()).filter(Boolean)[0];
  return line || '(sin salida)';
}

/** Primera linea que huele a fallo, para que el reporte diga el motivo y no
 *  el banner del chequeo. */
function reason(s) {
  const lines = String(s || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /FAIL|STALE|error/i.test(l)) || lines[0] || '(sin salida)';
}

function read(p) {
  return fs.readFileSync(p, 'utf8');
}

function replaceOnce(file, re, replacement) {
  const before = read(file);
  const after = before.replace(re, replacement);
  if (after === before) throw new Error('la mutacion no encontro su patron en ' + path.relative(PACK, file));
  fs.writeFileSync(file, after);
}

function append(file, text) {
  fs.writeFileSync(file, read(file) + text);
}

function copyPack(dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(PACK, dest, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(PACK, src).split(path.sep).join('/');
      if (rel === '') return true;
      if (SKIP.has(rel)) return false;
      return !['.git', 'node_modules', '.freebuff'].includes(rel.split('/')[0]);
    },
  });
  for (const [link, target] of JUNCTIONS) {
    const abs = path.join(dest, link);
    if (fs.existsSync(abs)) continue;
    fs.symlinkSync(path.join(dest, target), abs, process.platform === 'win32' ? 'junction' : 'dir');
  }
}

function runChecker(dir, c) {
  let status = 0;
  let out = '';
  try {
    out = execFileSync(process.execPath, [path.join(dir, '.opencode', 'bin', c.checker)].concat(c.args || []), {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch (e) {
    status = typeof e.status === 'number' ? e.status : -1;
    out = String(e.stdout || '') + String(e.stderr || '');
  }
  return { status, out };
}

const AGENT_FIXTURE = [
  '---',
  'description: agent de prueba del meta-test (solo existe en la copia temporal)',
  'mode: subagent',
  'permission:',
  '  edit: deny',
  '---',
  '',
  'No se usa desde ningun lado: su unico fin es mover el conteo de agents.',
  '',
].join('\n');

const CASES = [
  {
    id: 'lint-docs',
    what: 'un enlace relativo roto (R6)',
    checker: 'lint-docs.js',
    args: ['--dir', '.'],
    expect: /R6=1/,
    mutate: (dir) => append(path.join(dir, '.opencode', 'README.md'), '\n[roto](../no-existe-battery-meta.md)\n'),
  },
  {
    id: 'counts',
    what: 'un agent que los bloques ## Counts no reflejan',
    checker: 'counts.js',
    args: ['--check'],
    expect: /STALE:/,
    mutate: (dir) => fs.writeFileSync(path.join(dir, '.opencode', 'agents', 'zz-battery-meta.md'), AGENT_FIXTURE),
  },
  {
    id: 'wiring-test',
    what: 'un command despachado a un agent inexistente (W1)',
    checker: 'wiring-test.js',
    args: [],
    expect: /FAIL\s+W1/,
    mutate: (dir) => replaceOnce(path.join(dir, '.opencode', 'commands', 'verify.md'), /^agent:\s*\S+/m, 'agent: agente-fantasma'),
  },
  {
    id: 'validate-frontmatter',
    what: 'un agent sin el campo mode',
    checker: 'validate-frontmatter.js',
    args: [],
    expect: /missing required field: mode/,
    mutate: (dir) => replaceOnce(path.join(dir, '.opencode', 'agents', 'planner.md'), /^mode:.*\r?\n/m, ''),
  },
  {
    id: 'smoke-test',
    what: 'un pack sin opencode.json',
    checker: 'smoke-test.js',
    args: [],
    expect: /FAIL\s+opencode\.json exists/,
    mutate: (dir) => fs.rmSync(path.join(dir, 'opencode.json')),
  },
  {
    id: 'eval-static',
    what: 'un gate del SDD que falta (E8)',
    checker: 'eval-static.js',
    args: [],
    expect: /FAIL\s+E8/,
    mutate: (dir) => fs.rmSync(path.join(dir, '.opencode', 'commands', 'trace.md')),
  },
];

function run() {
  console.log('Pack: ' + PACK);
  console.log('Work: ' + WORK);

  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });

  for (const c of CASES) {
    head(c.id + ' - ' + c.what);
    const dir = path.join(WORK, c.id);
    try {
      copyPack(dir);

      const control = runChecker(dir, c);
      if (control.status !== 0) {
        bad('el control sale ' + control.status + ' sin mutacion: ' + reason(control.out));
        continue;
      }
      if (c.expect.test(control.out)) {
        bad('el patron de fallo ya aparece en el control (' + c.expect.source + '): ' + reason(control.out));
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
      bad('excepcion: ' + firstLine(e.message));
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
    }
  }

  console.log('');
  console.log('================================');
  if (fail > 0) {
    console.log('  BATTERY META TEST FAILED (' + fail + ' verificadores sin control negativo)');
  } else {
    console.log('  BATTERY META TEST PASSED');
    console.log('  ' + CASES.length + ' verificadores fallan con su defecto y pasan sin el');
  }
  console.log('================================');
}

try {
  run();
} finally {
  try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* best effort */ }
}

process.exit(fail > 0 ? 1 : 0);
