#!/usr/bin/env node
/**
 * smoke-test.js - verify the starter pack is healthy
 *
 * Checks:
 *   - structure (required files and folders)
 *   - counts (agents, skills, commands, bin scripts)
 *   - junctions (agent, skill — backwards compat for opencode 1.17.x)
 *   - bin scripts (instinct.js, context.js, prd not needed)
 *   - frontmatter (every agent/command has description, every skill has name)
 *
 * Usage:
 *   node .opencode/bin/smoke-test.js          # full check
 *   node .opencode/bin/smoke-test.js --quiet  # only show failures
 *
 * Exit codes:
 *   0 = all passed
 *   1 = at least one FAIL
 */

const fs = require('fs');
const path = require('path');
const { execSync, execFileSync } = require('child_process');
const os = require('os');

const CWD = process.cwd();
const QUIET = process.argv.includes('--quiet');

let passed = 0, failed = 0, warnings = 0;

function check(name, fn) {
  try {
    const result = fn();
    if (result === false) {
      if (!QUIET) console.log(`  FAIL  ${name}`);
      failed++;
    } else if (typeof result === 'object' && result.warn) {
      if (!QUIET) console.log(`  WARN  ${name}: ${result.warn}`);
      warnings++;
    } else {
      if (!QUIET) console.log(`  ok    ${name}`);
      passed++;
    }
  } catch (e) {
    if (!QUIET) console.log(`  FAIL  ${name}: ${e.message}`);
    failed++;
  }
}

function countFiles(dir, ext) {
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir).filter(f => f.endsWith(ext) && f !== 'INDEX.md').length;
}


function readFile(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}

function hasFrontmatter(dir, key) {
  if (!fs.existsSync(dir)) return false;
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.md') && f !== 'INDEX.md');
  return files.every(f => readFile(path.join(dir, f)).match(new RegExp(`^${key}:`, 'm')));
}

function testScript(p, args = '') {
  try {
    const out = execSync(`node "${p}" ${args}`, { encoding: 'utf8', stdio: 'pipe' });
    return out.length > 0;
  } catch {
    return false;
  }
}

console.log('Starter Pack Smoke Test');
console.log('=======================');
console.log('');

console.log('[Structure]');
check('opencode.json exists', () => fs.existsSync('opencode.json'));
check('.opencode/AGENTS.md exists', () => fs.existsSync('.opencode/AGENTS.md'));
check('.opencode/manual/README.md exists', () => fs.existsSync('.opencode/manual/README.md'));
check('.opencode/README.md exists', () => fs.existsSync('.opencode/README.md'));
check('.opencode/CHANGELOG.md exists', () => fs.existsSync('.opencode/CHANGELOG.md'));
check('.opencode/ folder', () => fs.existsSync('.opencode'));
check('.agents/ folder', () => fs.existsSync('.agents'));

console.log('');
console.log('[Counts]');
const agents = countFiles('.opencode/agents', '.md');
const skills = fs.existsSync('.agents/skills') ? fs.readdirSync('.agents/skills').filter(d => {
  try { return fs.statSync(path.join('.agents/skills', d)).isDirectory(); } catch { return false; }
}).length : 0;
const commands = countFiles('.opencode/commands', '.md');
const binScripts = countFiles('.opencode/bin', '.js');

// Instalaciones filtradas por stack (-Stack flutter|node|...) traen menos agents
// que el pack maestro. `.opencode/.stack` lo marca (lo escribe init-opencode.ps1).
const stackMarker = (() => {
  try { return fs.readFileSync('.opencode/.stack', 'utf8').trim(); } catch { return null; }
})();
const minAgents = stackMarker ? 45 : 64;
const scope = stackMarker ? `stack=${stackMarker}` : 'full pack';

check(`agents (got ${agents}, min ${minAgents} for ${scope})`, () => agents >= minAgents);
check(`skills (got ${skills}, expected 10+)`, () => skills >= 10);
check(`commands (got ${commands}, expected 47+)`, () => commands >= 47);
check(`bin scripts (got ${binScripts}, expected 2+)`, () => binScripts >= 2);

console.log('');
console.log('[Legacy junctions (must be absent)]');
check('.opencode/agent absent (legacy compat junction removed)', () => !fs.existsSync('.opencode/agent'));
check('.opencode/skill absent (legacy compat junction removed)', () => !fs.existsSync('.opencode/skill'));

console.log('');
console.log('[Bin scripts]');
check('instinct.js runs (help command)', () => testScript('.opencode/bin/instinct.js', 'help'));
check('context.js runs (--skills)', () => testScript('.opencode/bin/context.js', '--skills'));
check('smoke-test.js itself runs', () => true);

console.log('');
console.log('[Frontmatter]');
check('agents have description:', () => hasFrontmatter('.opencode/agents', 'description'));
check('commands have description:', () => hasFrontmatter('.opencode/commands', 'description'));
check('SKILL.md files have name:', () => {
  if (!fs.existsSync('.agents/skills')) return { warn: '.agents/skills missing' };
  const dirs = fs.readdirSync('.agents/skills').filter(d => {
    try { return fs.statSync(path.join('.agents/skills', d)).isDirectory(); } catch { return false; }
  });
  return dirs.every(d => {
    const skill = path.join('.agents/skills', d, 'SKILL.md');
    if (!fs.existsSync(skill)) return { warn: `${d}/SKILL.md missing` };
    return readFile(skill).match(/^name:/m);
  });
});

check('validate-frontmatter.js runs', () => testScript('.opencode/bin/validate-frontmatter.js', '--quiet'));

console.log('');
console.log('[Integrity gates]');
check('verify-lockfile.js --check', () => {
  // Un install filtrado por stack no coincide con el lock del pack completo
  // (faltan skills a proposito). El lock solo aplica al arbol maestro.
  if (fs.existsSync('.opencode/.stack')) return { warn: 'install filtrado por stack: lock del pack completo no aplica' };
  return testScript('.opencode/bin/verify-lockfile.js', '--check');
});
check('scan-secrets.js (tracked files)', () => testScript('.opencode/bin/scan-secrets.js'));
check('setup-mcp usa esquema V2 (mcp.servers + environment)', () => {
  const s = readFile('.opencode/bin/setup-mcp.js') || '';
  if (!/mcp\.servers/.test(s) || !/environment/.test(s)) throw new Error('setup-mcp no usa mcp.servers/environment');
  if (/opencode\.mcp\[/.test(s)) throw new Error('setup-mcp aun usa opencode.mcp[name] (V1)');
  return true;
});
check('ningun agente usa permission: V1', () => {
  const dir = '.opencode/agents';
  if (!fs.existsSync(dir)) return { warn: 'agents/ missing' };
  const bad = fs.readdirSync(dir).filter(f => f.endsWith('.md') && /^permission:\s*$/m.test(readFile(path.join(dir, f)) || ''));
  if (bad.length) throw new Error(bad.slice(0, 3).join(', '));
  return true;
});

console.log('');
console.log('[Counts]');
// Los bloques ## Counts de los README cuentan ficheros en disco. Si se crean
// o borran archivos sin regenerarlos, las cifras publicadas mienten.
check('bloques ## Counts frescos (counts.js --check)', () => {
  try {
    execSync('node ".opencode/bin/counts.js" --check', { encoding: 'utf8', stdio: 'pipe' });
    return true;
  } catch (e) {
    const stale = ((e.stdout || '') + '').trim();
    throw new Error(
      `${stale || 'conteos desactualizados'} -> node .opencode/bin/counts.js --update <archivo>`
    );
  }
});

console.log('');
console.log('[Stack filter integrity]');
// Estos checks cubren los dos bugs que el filtro de stack provoca si nadie
// los vigila: (1) comandos cuyo `agent:` apunta a un agente descartado y
// (2) puntos de despacho sin fallback cuando el agente no esta instalado.
const BUILTIN_AGENTS = ['build', 'plan', 'general', 'explore', 'compaction', 'title', 'task', 'session'];

function commandAgent(file) {
  const raw = readFile(file);
  if (!raw) return null;
  const fm = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return null;
  const a = fm[1].match(/^\s*agent:\s*(\S+)/m);
  return a ? a[1].trim() : null;
}

check('no orphan commands (each agent: must exist)', () => {
  if (!fs.existsSync('.opencode/agents') || !fs.existsSync('.opencode/commands')) {
    return { warn: 'agents/ or commands/ missing' };
  }
  const agents = new Set(
    fs.readdirSync('.opencode/agents').filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, ''))
  );
  const orphans = [];
  for (const f of fs.readdirSync('.opencode/commands').filter((f) => f.endsWith('.md'))) {
    const a = commandAgent(path.join('.opencode/commands', f));
    if (a && !BUILTIN_AGENTS.includes(a) && !agents.has(a)) orphans.push(`${f} -> ${a}`);
  }
  if (orphans.length) throw new Error(orphans.join(', '));
  return true;
});

check('dispatch points document the stack fallback', () => {
  const DISPATCH = [
    '.opencode/commands/route.md',
    '.opencode/commands/pr-review.md',
    '.opencode/commands/orchestrate.md',
    '.opencode/commands/list-agents.md',
    '.opencode/manual/ROUTE.md',
    '.agents/skills/router/SKILL.md',
    '.opencode/agents/build-error-resolver.md',
    '.opencode/AGENTS.md',
  ];
  const MARKER = /filtro de stack|\.opencode\/\.stack|Agent Availability|Antes de despachar|no existe|Disponibilidad|Availability/;
  const missing = DISPATCH.filter((f) => {
    if (!fs.existsSync(f)) return true;
    return !MARKER.test(readFile(f) || '');
  });
  if (missing.length) throw new Error(`sin nota de fallback: ${missing.join(', ')}`);
  return true;
});

check('no dispatch entry names a pruned agent', () => {
  // El instalador deja aqui los agentes que descarto por stack. Sin este
  // archivo (pack maestro, o --all-agents) no hay nada que comprobar.
  if (!fs.existsSync('.opencode/.pruned-agents')) {
    // Sin lista no hay nada que comprobar: pack maestro o instalacion --all-agents.
    // Si hay .stack pero no lista, la instalacion es vieja: avisar sin romper.
    return fs.existsSync('.opencode/.stack')
      ? { warn: 'falta .opencode/.pruned-agents; reinstala para habilitar el chequeo' }
      : true;
  }
  const pruned = readFile('.opencode/.pruned-agents').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!pruned.length) return true;

  const kept = new Set(
    fs.existsSync('.opencode/agents')
      ? fs.readdirSync('.opencode/agents').filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, ''))
      : []
  );
  const SURFACES = [
    '.agents/skills/router/SKILL.md',
    ...(fs.existsSync('.opencode/commands')
      ? fs.readdirSync('.opencode/commands').filter((f) => f.endsWith('.md')).map((f) => '.opencode/commands/' + f)
      : []),
    ...(fs.existsSync('.opencode/agents')
      ? fs.readdirSync('.opencode/agents').filter((f) => f.endsWith('.md')).map((f) => '.opencode/agents/' + f)
      : []),
    '.opencode/AGENTS.md',
    '.opencode/manual/ROUTE.md',
  ];
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mentions = (t, n) => new RegExp('(^|[^A-Za-z0-9_-])' + esc(n) + '($|[^A-Za-z0-9_-])').test(t);
  // Misma regla que el instalador: solo cuentan las entradas de dispatch (fila
  // de tabla o vineta) cuya unica mencion de agente es una podada.
  const isEntry = (l) => /^[ \t]*\|/.test(l) || /^[ \t]*([-*]|[0-9]+\.)[ \t]/.test(l);

  const bad = [];
  for (const f of SURFACES) {
    if (!fs.existsSync(f)) continue;
    for (const line of (readFile(f) || '').split(/\r?\n/)) {
      if (!isEntry(line)) continue;
      if (!pruned.some((n) => mentions(line, n))) continue;
      if ([...kept].some((k) => mentions(line, k))) continue;
      bad.push(f + ': ' + line.trim().slice(0, 60));
    }
  }
  if (bad.length) throw new Error(bad.slice(0, 3).join(' | '));
  return true;
});

console.log('');
console.log('[No broken paths in pack]');
function findBrokenRefs() {
  if (!fs.existsSync('.opencode')) return [];
  const knownSkills = ['api-design', 'backend-patterns', 'coding-standards', 'documentation-lookup', 'error-handling', 'frontend-patterns', 'git-workflow', 'intent-driven-development', 'mcp-server-patterns', 'security-review', 'task-decomposition', 'tdd-workflow', 'verification-loop', 'caveman'];
  const broken = [];
  const files = require('child_process').execSync(
    `powershell -NoProfile -Command "Get-ChildItem -Path .opencode -Recurse -File -Force | Where-Object { $_.FullName -notmatch 'node_modules' } | Select-Object -ExpandProperty FullName"`,
    { encoding: 'utf8', stdio: 'pipe' }
  ).split('\n').filter(Boolean);
  for (const f of files) {
    const c = readFile(f);
    const matches = c.match(/skills\/([\w-]+)\//g);
    if (matches) {
      for (const m of matches) {
        const name = m.replace('skills/', '').replace('/', '');
        if (!knownSkills.includes(name)) broken.push(`${path.basename(f)}: skills/${name}/`);
      }
    }
    if (c.match(/rules\//)) broken.push(`${path.basename(f)}: rules/`);
    if (c.match(/CLAUDE_PLUGIN_ROOT/)) broken.push(`${path.basename(f)}: CLAUDE_PLUGIN_ROOT`);
  }
  return broken;
}
try {
  const broken = findBrokenRefs();
  check('no broken skill/rules/CLAUDE_PLUGIN refs in .opencode', () => broken.length === 0);
  if (broken.length > 0 && !QUIET) {
    console.log('');
    console.log('  Broken refs found:');
    for (const b of broken) console.log(`    - ${b}`);
  }
} catch (e) {
  if (!QUIET) console.log(`  SKIP  broken-refs check (powershell not available): ${e.message}`);
}

console.log('');
console.log('[project-init --refresh (P8 regression)]');
// El bug de P8 no lo veia ningun chequeo: la regex de secciones manuales exigia
// `\n` y los PROJECT.md reales son CRLF, asi que un refresh borraba License,
// glosario, notas y overrides sin fallar. Fixture CRLF + doble refresh.
const p8 = (() => {
  const templateSrc = path.join(__dirname, '..', 'templates', 'PROJECT.md.template');
  if (!fs.existsSync(templateSrc)) return { warn: 'PROJECT.md.template missing' };
  let dir = null;
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-p8-'));
    const mk = (rel, body) => {
      const p = path.join(dir, rel);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, body);
    };
    fs.mkdirSync(path.join(dir, '.opencode', 'bin'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.opencode', 'templates'), { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'project-init.js'), path.join(dir, '.opencode', 'bin', 'project-init.js'));
    fs.copyFileSync(templateSrc, path.join(dir, '.opencode', 'templates', 'PROJECT.md.template'));
    mk('opencode.json', '{}\n');
    mk('.opencode/package.json', JSON.stringify({ name: 'fixture', description: 'from package.json', engines: { node: '>=18' } }));
    mk('.opencode/agents/a.md', '---\ndescription: a\n---\n');
    mk('.opencode/commands/c.md', '---\ndescription: c\n---\n');
    mk('.agents/skills/s/SKILL.md', '---\nname: s\ndescription: s\n---\n');
    const seed = [
      '# fixture - Project Context',
      '',
      '> **Status**: fresh (today) - **Init**: 2026-01-01 - **Refresh**: 2026-01-01 - **Stale after**: 3 days',
      '',
      '## Identity',
      '<!-- auto: x -->',
      '',
      '- **Name**: fixture',
      '- **Description**: **Hand-written description** que debe sobrevivir.',
      '',
      '## Build & Run',
      '<!-- auto+manual: x -->',
      '',
      '<!-- Override the detected commands above. Refresh keeps your edits. -->',
      '- **Install**: `node init-opencode.js --project-path <ruta>`',
      '',
      '## Entry Points',
      '<!-- auto: x -->',
      '',
      '- `init-opencode.js`',
      '',
      '## Glossary',
      '<!-- manual: x -->',
      '',
      '- **router**: tabla de despacho.',
      '',
      '## Non-Negotiables',
      '<!-- manual: x -->',
      '',
      '- **License**: MIT (from LICENSE)',
      '',
      '## Token / MCP Opt-in (manual - preserved across refreshes)',
      '<!-- manual: x -->',
      '- **Default**: cerrados.',
      '',
    ].join('\r\n');
    mk('docs/PROJECT.md', seed);
    const run = () => execFileSync(process.execPath,
      [path.join(dir, '.opencode', 'bin', 'project-init.js'), '--refresh'],
      { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
    run();
    const first = fs.readFileSync(path.join(dir, 'docs', 'PROJECT.md'), 'utf8');
    run();
    const second = fs.readFileSync(path.join(dir, 'docs', 'PROJECT.md'), 'utf8');
    return { first, second };
  } catch (e) {
    return { error: e.message };
  } finally {
    if (dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* noop */ } }
  }
})();

check('refresh preserva manuales, override, descripcion y entry points', () => !p8.error && !p8.warn &&
  p8.first.includes('- **License**: MIT (from LICENSE)') &&
  p8.first.includes('## Token / MCP Opt-in') &&
  p8.first.includes('node init-opencode.js --project-path') &&
  p8.first.includes('**Hand-written description**') &&
  p8.first.includes('`init-opencode.js`'));
check('refresh no deja el estado en stale', () => !p8.error && !p8.warn && /fresh \(today\)/.test(p8.first));
check('refresh es idempotente (2 pasadas, mismo byte)', () => !p8.error && !p8.warn && p8.first === p8.second);
if (p8.warn) check('refresh: fixture disponible', () => ({ warn: p8.warn }));

console.log('');
console.log('[Prose lint (lint-docs.js) — 7 reglas]');
// validate-frontmatter y smoke-test daban verde con backticks rotos, frases
// truncadas, sintaxis V1 y `state.js ""` en el repo: ninguno de los dos lee
// prosa. lint-docs.js si. R6/R7 nacieron de una auditoria posterior que
// encontro 12 enlaces muertos y 5 caracteres mojibake que todos los
// demas verificadores pasaron en verde.
const LINT_RULES = [
  ['R1', 'backticks sin cerrar'],
  ['R2', 'frases truncadas'],
  ['R3', 'sintaxis V1 de subagente'],
  ['R4', 'state.js con cadena vacia'],
  ['R5', 'fase de state no numerica'],
  ['R6', 'enlaces relativos rotos'],
  ['R7', 'mojibake / UTF-8 doble'],
];
const lintOut = (() => {
  try {
    return execSync(`node "${path.join(__dirname, 'lint-docs.js')}"`, { encoding: 'utf8', stdio: 'pipe' });
  } catch (e) {
    return `${e.stdout || ''}${e.stderr || ''}`;
  }
})();
// Si el script ni siquiera arranco, no damos verde por silencio.
const lintRan = /lint-docs: \d+ \.md scanned/.test(lintOut);
const lintFindings = lintOut.split('\n').filter((l) => /^\s+R[1-7]\s/.test(l));
if (lintFindings.length && !QUIET) {
  console.log('  Hallazgos:');
  for (const l of lintFindings) console.log(`    ${l.trim()}`);
}
for (const [id, label] of LINT_RULES) {
  const n = lintFindings.filter((l) => new RegExp(`^\\s+${id}\\s`).test(l)).length;
  check(`lint ${id} ${label}`, () => lintRan && n === 0);
}

console.log('');
console.log('=======================');
console.log(`PASSED:   ${passed}`);
console.log(`WARNINGS: ${warnings}`);
console.log(`FAILED:   ${failed}`);
console.log('=======================');

if (failed > 0) {
  console.log('');
  console.log('SMOKE TEST FAILED — see issues above');
  process.exit(1);
} else if (warnings > 0) {
  console.log('');
  console.log('SMOKE TEST PASSED (with warnings — non-blocking)');
  process.exit(0);
} else {
  console.log('');
  console.log('SMOKE TEST PASSED');
  process.exit(0);
}
