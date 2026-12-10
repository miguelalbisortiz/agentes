#!/usr/bin/env node
/**
 * hookify-test.js - ejecuta el plugin REAL contra eventos, sin API ni opencode
 *
 * WHY THIS EXISTS
 *   El SecretBlocker estuvo meses siendo un no-op en win32: los patrones usan
 *   separadores POSIX y las rutas de Windows llegan con `\`. El fix se
 *   verifico con una replica de las regexes escrita a mano, que es justo lo
 *   que puede divergir del plugin. Un gate no debe probar su propia copia.
 *
 * QUE HACE
 *   Copia `.opencode/plugins/hookify.ts` a un harness temporal, le pone un
 *   stub de `@opencode/plugin` y lo importa con Node (type stripping >=22.18).
 *   Registra el hook `execute.before` con un ctx falso y dispara eventos:
 *   escrituras a rutas secretas (deben lanzar) y comandos destructivos (deben
 *   escribir el log con el secreto redactado). El plugin no se modifica.
 *
 *   Es un gate del pack maestro: requiere Node >=22.18 para importar .ts.
 *   La CI usa Node 24. No se copia a los proyectos (DEV_ONLY_BIN).
 *
 * USO
 *   node .opencode/bin/hookify-test.js
 *
 * EXIT
 *   0 todos los casos pasan · 1 cualquier fallo o runtime sin type stripping.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = process.cwd();
const PLUGIN = path.join(ROOT, '.opencode', 'plugins', 'hookify.ts');
const HARNESS = fs.mkdtempSync(path.join(os.tmpdir(), 'hookify-test-'));

let passed = 0;
let failed = 0;

function ok(name, detail) {
  passed++;
  console.log('  ok    ' + name + (detail ? ' (' + detail + ')' : ''));
}

function bad(name, detail) {
  failed++;
  console.log('  FAIL  ' + name + (detail ? ': ' + detail : ''));
}

function assert(name, cond, detail) {
  if (cond) ok(name);
  else bad(name, detail);
}

/** Dispara el hook y devuelve el error (o null). */
async function fire(hook, tool, input) {
  try {
    await hook({ tool, input });
    return null;
  } catch (e) {
    return e;
  }
}

/** Silencia el warning del hook destructivo para no ensuciar el reporte. */
async function quiet(fn) {
  const orig = console.warn;
  console.warn = () => {};
  try { return await fn(); } finally { console.warn = orig; }
}

function buildHarness() {
  const plugins = path.join(HARNESS, 'plugins');
  const stub = path.join(HARNESS, 'node_modules', '@opencode', 'plugin');
  const project = path.join(HARNESS, 'project');
  fs.mkdirSync(plugins, { recursive: true });
  fs.mkdirSync(stub, { recursive: true });
  fs.mkdirSync(project, { recursive: true });

  if (!fs.existsSync(PLUGIN)) throw new Error('no existe ' + path.relative(ROOT, PLUGIN));
  const copy = path.join(plugins, 'hookify.ts');
  fs.copyFileSync(PLUGIN, copy);

  fs.writeFileSync(
    path.join(stub, 'package.json'),
    JSON.stringify({ name: '@opencode/plugin', version: '0.0.0', type: 'module', exports: './index.mjs' }),
  );
  fs.writeFileSync(
    path.join(stub, 'index.mjs'),
    'export const Plugin = { define: (o) => o };\n',
  );
  return { copy, project };
}

async function main() {
  console.log('hookify-test: plugin real, eventos sinteticos');

  let harness;
  try {
    harness = buildHarness();
  } catch (e) {
    bad('harness', e.message);
    return;
  }

  const { copy, project } = harness;
  const logPath = path.join(project, '.opencode', 'logs', 'destructive.log');
  const readLog = () => {
    try { return fs.readFileSync(logPath, 'utf8'); } catch { return ''; }
  };

  let mod;
  try {
    mod = await import(pathToFileURL(copy).href);
  } catch (e) {
    const msg = String(e && e.message);
    if (/ERR_UNKNOWN_FILE_EXTENSION|strip-types|Unknown file extension/i.test(msg)) {
      bad('import', 'Node ' + process.versions.node + ' cannot import .ts; needs >=22.18 (type stripping)');
    } else {
      bad('import', msg.split('\n')[0]);
    }
    return;
  }

  const hooks = {};
  try {
    await mod.default.setup({
      tool: { hook: (name, fn) => { hooks[name] = fn; } },
      location: { directory: project },
    });
  } catch (e) {
    bad('setup', String(e && e.message).split('\n')[0]);
    return;
  }

  const hook = hooks['execute.before'];
  if (typeof hook !== 'function') {
    bad('hook', 'execute.before no quedo registrado');
    return;
  }
  ok('hook', 'execute.before registrado');

  // ── SecretBlocker: debe lanzar ───────────────────────────────────────────
  const blocked = [
    ['win32 .env', 'write', { filePath: 'D:\\repo\\.env' }],
    ['win32 .env.local', 'edit', { file_path: 'D:\\repo\\.env.local' }],
    ['posix .env', 'write', { path: '/home/dev/app/.env' }],
    ['ssh private key', 'write', { filePath: '/home/dev/.ssh/id_ed25519' }],
    ['aws credentials', 'write', { filePath: 'C:\\Users\\dev\\.aws\\credentials' }],
    ['pem', 'write', { filePath: 'D:\\repo\\certs\\server.pem' }],
    ['key', 'write', { filePath: 'D:\\repo\\app.key' }],
    ['secrets dir', 'write', { filePath: 'D:\\repo\\secrets\\token.txt' }],
    ['kube config', 'write', { filePath: '/home/dev/.kube/config' }],
    ['gcloud adc', 'write', { filePath: 'C:\\Users\\dev\\.config\\gcloud\\adc.json' }],
  ];
  for (const [name, tool, input] of blocked) {
    const e = await fire(hook, tool, input);
    assert('block ' + name, !!e && /\[hookify:SecretBlocker\]/.test(String(e.message)),
      e ? 'no lanzo SecretBlocker' : 'no bloqueo');
  }

  // ── SecretBlocker: debe permitir ─────────────────────────────────────────
  const allowed = [
    ['env example', 'write', { filePath: 'D:\\repo\\.env.example' }],
    ['env sample', 'write', { filePath: '/repo/.env.sample' }],
    ['ssh public key', 'write', { filePath: 'C:\\Users\\dev\\.ssh\\id_rsa.pub' }],
    ['source file', 'write', { filePath: 'D:\\repo\\src\\app.ts' }],
    ['secrets.txt', 'write', { filePath: 'D:\\repo\\secrets.txt' }],
    ['empty path', 'write', {}],
    ['non-write tool with secret path', 'bash', { filePath: 'D:\\repo\\.env' }],
  ];
  for (const [name, tool, input] of allowed) {
    const e = await fire(hook, tool, input);
    assert('allow ' + name, e === null, e ? String(e.message).split('\n')[0] : '');
  }

  // ── DestructiveWarner: debe loguear con secreto redactado ────────────────
  await quiet(() => fire(hook, 'bash', { command: 'git reset --hard HEAD~1' }));
  assert('log git reset --hard', /\[git reset --hard\]/.test(readLog()));

  await quiet(() => fire(hook, 'shell', { command: 'git push --force origin main' }));
  assert('log git push --force', /\[git push --force\]/.test(readLog()));

  await quiet(() => fire(hook, 'bash', { command: 'git reset --hard && curl -H "Authorization: Bearer abcdefgh12345678" https://x' }));
  const logAfterToken = readLog();
  assert('redact Bearer token', !logAfterToken.includes('abcdefgh12345678') && /Bearer \*\*\*/.test(logAfterToken));

  await quiet(() => fire(hook, 'bash', { command: 'psql postgres://admin:hunter2pass@db.local/app && git reset --hard' }));
  const logAfterDsn = readLog();
  assert('redact url password', !logAfterDsn.includes('hunter2pass') && /admin:\*\*\*@/.test(logAfterDsn));

  const beforeBenign = readLog();
  await quiet(() => fire(hook, 'bash', { command: 'rm -rf ./build' }));
  await quiet(() => fire(hook, 'bash', { command: 'npm test' }));
  assert('ignore relative rm / benign', readLog() === beforeBenign);

  const long = 'git clean -fdx ' + 'x'.repeat(600);
  await quiet(() => fire(hook, 'exec', { command: long }));
  assert('truncate log line', /\[truncated\]/.test(readLog()));

  // ── El log va al proyecto, no al cwd del proceso ─────────────────────────
  const packLog = path.join(ROOT, '.opencode', 'logs', 'destructive.log');
  const packLogBefore = (() => { try { return fs.readFileSync(packLog, 'utf8'); } catch { return null; } })();
  await quiet(() => fire(hook, 'bash', { command: 'git reset --hard' }));
  assert('log under ctx.location.directory', fs.existsSync(logPath));
  const packLogAfter = (() => { try { return fs.readFileSync(packLog, 'utf8'); } catch { return null; } })();
  assert('cwd log untouched', packLogBefore === packLogAfter);

  // ── Un fallo al escribir el log no rompe la sesion ───────────────────────
  const notADir = path.join(HARNESS, 'file-not-dir');
  fs.writeFileSync(notADir, 'x');
  const hooksBad = {};
  await mod.default.setup({
    tool: { hook: (name, fn) => { hooksBad[name] = fn; } },
    location: { directory: notADir },
  });
  const e = await quiet(() => fire(hooksBad['execute.before'], 'bash', { command: 'git reset --hard' }));
  assert('log failure does not throw', e === null, e ? String(e.message).split('\n')[0] : '');
}

main()
  .catch((e) => bad('unexpected', String(e && e.stack || e).split('\n')[0]))
  .finally(() => {
    try { fs.rmSync(HARNESS, { recursive: true, force: true }); } catch { /* best effort */ }
    console.log('');
    console.log('hookify-test: ' + (passed + failed) + ' checks | passed=' + passed + ' failures=' + failed);
    process.exitCode = failed === 0 ? 0 : 1;
  });
