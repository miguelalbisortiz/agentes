#!/usr/bin/env node
/**
 * eval-static.js - eval-driven development: static regression cases
 *
 * WHY THIS EXISTS
 *   The pack already ships verifiers that check *structure* (lint-docs,
 *   counts, wiring-test, validate-frontmatter, smoke-test). None of them
 *   checks *behaviour rules*. On 2026-10-06 AGENTS.md contradicted itself
 *   (auto-checkpoint vs behaviors 3 and 5) and nothing would have caught it
 *   coming back: the rules are prose, and no verifier reads prose for
 *   meaning.
 *
 *   This runner closes that gap. Each case in evals/cases/*.json states an
 *   invariant of the pack. If a change breaks one, the run fails and CI
 *   refuses the change.
 *
 * DESIGN
 *   - Cases are DATA, not code. Adding a regression = adding an object to
 *     evals/cases/*.json. No runner change needed.
 *   - Zero dependencies, Node stdlib only. Same contract as the other CLIs:
 *     ASCII output, --json, exit 0 = pass / 1 = fail.
 *   - Root is process.cwd() so it works identically locally and in CI.
 *
 * CASE KINDS
 *   files    every path in `files` must exist
 *   present  `pattern` must match >= `min` times across `files`
 *   absent   `pattern` must match 0 times across `files`
 *   count    matches of `pattern` across `files` must satisfy
 *            `equals` | `gte` | `lte`
 *   every    every file in `dir` matching `glob` must contain `pattern`
 *   heading  every `SECTION` reference found via `pattern` in `file` must
 *            resolve to a heading in `target`
 *   orphan   strict reachability scan: 0 agents/skills/commands may be
 *            reachable only through a catalog
 *   metric   run a sibling CLI with `args` + --json and assert on `field`
 *   chain    each SDD command's "Siguiente" line names the next hop
 *   router   the dispatch router stays within its byte budget and keeps every
 *            frozen row of evals/cases/router-rows.json (no lost destinations)
 *   routed   every command in `dir` matching `glob` is named as /name in one
 *            of the `in` surfaces
 *
 * Usage:
 *   node .opencode/bin/eval-static.js              # run all cases
 *   node .opencode/bin/eval-static.js --json       # machine readable
 *   node .opencode/bin/eval-static.js --quiet      # summary only
 *
 * Exit codes:
 *   0 = every case passed
 *   1 = at least one case failed, or the dataset is unreadable
 */

const fs = require('fs');
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = process.cwd()
const CASES_DIR = path.join(ROOT, 'evals', 'cases')
const QUIET = process.argv.includes('--quiet')
const AS_JSON = process.argv.includes('--json')

const results = []
let failures = 0

function record(c, ok, detail) {
  if (!ok) failures++
  results.push({ id: c.id, kind: c.kind, title: c.title, ok, detail: detail || '' })
}

function read(p) {
  try { return fs.readFileSync(p, 'utf8') } catch { return null }
}

/** Resolve `files` entries relative to ROOT. Missing files are reported. */
function readAll(files) {
  const missing = []
  const parts = []
  for (const f of files || []) {
    const t = read(path.join(ROOT, f))
    if (t === null) missing.push(f)
    else parts.push(t)
  }
  return { text: parts.join('\n'), missing }
}

function countMatches(text, re) {
  if (re.invalid) return 0
  // String.match only returns the first hit unless the regex is global.
  const g = new RegExp(re.source, re.flags.indexOf('g') === -1 ? re.flags + 'g' : re.flags)
  const m = text.match(g)
  return m ? m.length : 0
}

function newRegex(pattern, flags, multi) {
  let f = flags || ''
  if (multi && f.indexOf('m') === -1) f += 'm'
  try { return new RegExp(pattern, f) } catch (e) { return { invalid: e.message } }
}

// ---------------------------------------------------------------------------
// kinds
// ---------------------------------------------------------------------------

function kFiles(c) {
  const missing = (c.files || []).filter(f => !fs.existsSync(path.join(ROOT, f)))
  if (missing.length) return { ok: false, detail: 'faltan: ' + missing.join(', ') }
  return { ok: true, detail: (c.files || []).length + ' ficheros' }
}

function kPresent(c) {
  const { text, missing } = readAll(c.files)
  if (missing.length) return { ok: false, detail: 'faltan: ' + missing.join(', ') }
  const re = newRegex(c.pattern, c.flags, true)
  if (re.invalid) return { ok: false, detail: 'regex invalida: ' + re.invalid }
  const n = countMatches(text, re)
  const min = c.min === undefined ? 1 : c.min
  return { ok: n >= min, detail: n + ' >= ' + min }
}

function kAbsent(c) {
  let text = ''
  if (c.dir) {
    const dir = path.join(ROOT, c.dir || '')
    let names = []
    try { names = fs.readdirSync(dir) } catch { return { ok: false, detail: 'no existe ' + c.dir } }
    const globRe = newRegex('^' + (c.glob || '*').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
    const targets = names.filter(n => globRe.test(n))
    if (!targets.length) return { ok: false, detail: '0 ficheros en ' + c.dir }
    text = targets.map(n => read(path.join(dir, n)) || '').join('\n')
  } else {
    const r = readAll(c.files)
    if (r.missing.length) return { ok: false, detail: 'faltan: ' + r.missing.join(', ') }
    text = r.text
  }
  const re = newRegex(c.pattern, c.flags, true)
  if (re.invalid) return { ok: false, detail: 'regex invalida: ' + re.invalid }
  const n = countMatches(text, re)
  if (n === 0) return { ok: true, detail: '0 coincidencias' }
  const first = (text.match(re) || ['?'])[0]
  return { ok: false, detail: n + ' prohibidas (ej: "' + first.slice(0, 48) + '")' }
}

function kCount(c) {
  const { text, missing } = readAll(c.files)
  if (missing.length) return { ok: false, detail: 'faltan: ' + missing.join(', ') }
  const re = newRegex(c.pattern, c.flags, true)
  if (re.invalid) return { ok: false, detail: 'regex invalida: ' + re.invalid }
  const n = countMatches(text, re)
  if (c.equals !== undefined) return { ok: n === c.equals, detail: n + ' === ' + c.equals }
  if (c.gte !== undefined) return { ok: n >= c.gte, detail: n + ' >= ' + c.gte }
  if (c.lte !== undefined) return { ok: n <= c.lte, detail: n + ' <= ' + c.lte }
  return { ok: false, detail: 'case sin equals/gte/lte' }
}

function kEvery(c) {
  const dir = path.join(ROOT, c.dir || '')
  let names = []
  try { names = fs.readdirSync(dir) } catch { return { ok: false, detail: 'no existe ' + c.dir } }
  const globRe = newRegex('^' + (c.glob || '*').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
  const targets = names.filter(n => globRe.test && globRe.test(n))
  if (!targets.length) return { ok: false, detail: '0 ficheros en ' + c.dir }
  const re = newRegex(c.pattern, c.flags)
  if (re.invalid) return { ok: false, detail: 'regex invalida: ' + re.invalid }
  const bad = targets.filter(n => {
    const t = read(path.join(dir, n))
    return t === null || !re.test(t)
  })
  if (bad.length) return { ok: false, detail: bad.length + '/' + targets.length + ' sin el patron: ' + bad.slice(0, 6).join(', ') }
  return { ok: true, detail: targets.length + '/' + targets.length + ' cumplen' }
}

function kHeading(c) {
  let src = null
  if (c.dir) {
    // Concat every matching file in a directory: pointers are spread, not
    // concentrated in one document.
    let names = []
    try { names = fs.readdirSync(path.join(ROOT, c.dir)) } catch { return { ok: false, detail: 'no existe ' + c.dir } }
    const globRe = newRegex('^' + (c.glob || '*').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
    const targets = names.filter(n => globRe.test(n))
    src = targets.map(n => read(path.join(ROOT, c.dir, n)) || '').join('\n')
  } else {
    src = read(path.join(ROOT, c.file))
  }
  if (src === null || src === '') return { ok: false, detail: 'sin fuente' }
  const tgt = read(path.join(ROOT, c.target))
  if (tgt === null) return { ok: false, detail: 'no existe ' + c.target }
  const re = newRegex(c.pattern, c.flags, true)
  if (re.invalid) return { ok: false, detail: 'regex invalida: ' + re.invalid }
  const refs = []
  let m
  const global = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
  while ((m = global.exec(src)) !== null) refs.push((m[1] || '').trim())
  if (!refs.length) return { ok: false, detail: '0 referencias encontradas' }
  const headings = tgt.split(/\r?\n/).filter(l => /^#{1,6}\s/.test(l)).map(l => l.replace(/^#{1,6}\s*/, '').trim())
  // Pointers abbreviate: "§ Prompt Defense Baseline (GLOBAL)" targets the
  // heading "Prompt Defense Baseline (GLOBAL - all agents)". Match on the
  // reference with its closing parens trimmed, not on exact equality.
  const bad = []
  for (const r of refs) {
    const key = r.replace(/\)+$/, '')
    if (headings.some(h => h === r || h.indexOf(key) === 0)) continue
    if (bad.indexOf(r) === -1) bad.push(r)
  }
  if (bad.length) return { ok: false, detail: bad.length + ' sin resolver: ' + bad.slice(0, 5).join(' | ') }
  return { ok: true, detail: refs.length + '/' + refs.length + ' resueltas' }
}

// Catalogs are discovery surfaces, not dispatch surfaces: an entry that only
// appears there has no automatic path. Same exclusion strict_orphans uses.
const CATALOG_COMMANDS = ['list-agents', 'list-skills', 'list-mcps', 'start-here']
const CATALOG_FILES = [
  '.opencode/AGENTS_INDEX.md',
  '.agents/skills/INDEX.md',
  'README.md',
  '.opencode/manual/COMMANDS.md',
]

function kOrphan() {
  const agentsDir = path.join(ROOT, '.opencode', 'agents')
  const commandsDir = path.join(ROOT, '.opencode', 'commands')
  const skillsDir = path.join(ROOT, '.agents', 'skills')
  const listMd = (d) => { try { return fs.readdirSync(d).filter(f => f.endsWith('.md')).map(f => f.replace(/\.md$/, '')) } catch { return [] } }

  const agents = listMd(agentsDir)
  const commands = listMd(commandsDir)
  let skills = []
  try { skills = fs.readdirSync(skillsDir).filter(d => fs.existsSync(path.join(skillsDir, d, 'SKILL.md'))) } catch { skills = [] }

  const rd = (p) => read(p) || ''

  // Self-reference was this check's blind spot: every SKILL.md carries its own
  // `name:` in the frontmatter, and an agent/command file may name itself. When
  // all files are concatenated into one corpus, an artifact always finds
  // itself, so a skill with no dispatch path still passed. Reachability is now
  // evaluated per artifact, excluding the artifact's own file, and with word
  // boundaries so `caching` no longer counts as a mention of `caching-patterns`.
  const dispatch = [
    rd(path.join(skillsDir, 'router', 'SKILL.md')),
    rd(path.join(ROOT, '.opencode', 'AGENTS.md')),
    rd(path.join(ROOT, '.opencode', 'manual', 'ROUTE.md')),
  ].join('\n')

  const sources = [
    ...commands.filter(c => CATALOG_COMMANDS.indexOf(c) === -1).map(c => ({ name: c, text: rd(path.join(commandsDir, c + '.md')) })),
    ...agents.map(a => ({ name: a, text: rd(path.join(agentsDir, a + '.md')) })),
    ...skills.map(s => ({ name: s, text: rd(path.join(skillsDir, s, 'SKILL.md')) })),
  ]

  const tierB = [
    ...CATALOG_COMMANDS.map(c => rd(path.join(commandsDir, c + '.md'))),
    ...CATALOG_FILES.map(f => rd(path.join(ROOT, f))),
  ].join('\n')

  const mentions = (text, name) => {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp('(^|[^A-Za-z0-9_-])' + esc + '($|[^A-Za-z0-9_-])').test(text)
  }
  const reachable = (name) =>
    mentions(dispatch, name) ||
    sources.some(s => s.name !== name && mentions(s.text, name))

  // Agents and skills need an automatic dispatch path. Commands do not: the
  // user types them, so appearing only in the commands manual is legitimate.
  const scan = (names) => names.filter(n => !reachable(n) && mentions(tierB, n))
  const dead = (names) => names.filter(n => !reachable(n) && !mentions(tierB, n))

  const badAgents = scan(agents).concat(dead(agents))
  const badSkills = scan(skills).concat(dead(skills))
  const badCommands = dead(commands)
  const total = badAgents.length + badCommands.length + badSkills.length
  const detail = total === 0
    ? agents.length + ' agents / ' + skills.length + ' skills / ' + commands.length + ' commands'
    : ['agents: ' + badAgents.join(','), 'commands: ' + badCommands.join(','), 'skills: ' + badSkills.join(',')].filter(s => !/:$/.test(s)).join(' | ')
  return { ok: total === 0, detail }
}

function kMetric(c) {
  const bin = path.join(ROOT, '.opencode', 'bin', (c.tool || '') + '.js')
  if (!fs.existsSync(bin)) return { ok: false, detail: 'no existe ' + c.tool }
  let out
  try {
    // `args` permite medir otro escenario que el default del propio CLI (E7
    // mide el perfil instalado). --json va al final para no romper su parseo.
    out = execFileSync(process.execPath, [bin].concat(c.args || [], '--json'), { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    // A red metric is a legitimate, documented state: parse stdout anyway.
    out = String(e.stdout || '')
    if (!out) return { ok: false, detail: c.tool + ' sin salida: ' + e.message }
  }
  let data
  try { data = JSON.parse(out) } catch { return { ok: false, detail: c.tool + ' --json no es JSON valido' } }
  const v = data[c.field]
  if (v === undefined) return { ok: false, detail: 'sin campo "' + c.field + '"' }
  if (c.equals !== undefined) return { ok: v === c.equals, detail: String(v) + ' === ' + c.equals }
  if (c.gte !== undefined) return { ok: v >= c.gte, detail: String(v) + ' >= ' + c.gte }
  if (c.lte !== undefined) return { ok: v <= c.lte, detail: String(v) + ' <= ' + c.lte }
  return { ok: false, detail: 'case sin equals/gte/lte' }
}

/** La cadena SDD se rompio dos veces sin que nada la mirara: /plan cerraba
 *  con "implementar -> /verify" (salteaba /tasks) y /prd mandaba directo a
 *  /plan (salteaba /spec-lint). Esta regla exige que cada gate nombre en su
 *  linea "Siguiente" el eslabon documentado en el dataset.
 *  Anclado a una linea que EMPIEZA con "Siguiente:": la primera version
 *  aceptaba cualquier linea con la palabra y la descripcion de /plan ("El
 *  siguiente gate es /tasks") la satisfacia, asi que borrar el handoff real
 *  no ponia el check en rojo. Lo detecto el meta-test. */
function kChain(c) {
  const steps = c.steps || [];
  const bad = [];
  for (const step of steps) {
    let text = '';
    try { text = fs.readFileSync(path.join(ROOT, step.command), 'utf8'); } catch { bad.push(step.command + ': no existe'); continue; }
    const line = text.split(/\r?\n/).find((l) => /^\s*(?:[-*]|\d+\.)?\s*(?:\*\*)?Siguiente:/i.test(l) && l.includes(step.next));
    if (!line) bad.push(step.command + ' no apunta a ' + step.next);
  }
  return { ok: bad.length === 0, detail: bad.length ? bad.join(' | ') : steps.length + ' eslabones' };
}

/** Un comando de build que el router no nombra es invisible: el primary solo
 *  descubre comandos por esa tabla. `/react-build` existia en disco y el router
 *  solo mapeaba el error de build al agente `react-build-resolver`, asi que en
 *  vivo el modelo contestaba con recetas de npm (L07 fallo dos veces). */
function kRouted(c) {
  const dir = path.join(ROOT, c.dir || '')
  let names = []
  try { names = fs.readdirSync(dir) } catch { return { ok: false, detail: 'no existe ' + (c.dir || '') } }
  const globRe = newRegex('^' + (c.glob || '*').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
  if (globRe.invalid) return { ok: false, detail: 'glob invalido: ' + globRe.invalid }
  const targets = names.filter(n => globRe.test(n)).map(n => n.replace(/\.md$/, ''))
  if (!targets.length) return { ok: false, detail: '0 comandos en ' + (c.dir || '') + ' con ' + (c.glob || '*') }
  const surfaces = (c.in || []).map(f => read(path.join(ROOT, f)) || '')
  if (!surfaces.some(t => t.length)) return { ok: false, detail: 'sin superficie donde buscar (' + (c.in || []).join(', ') + ')' }
  // Se exige la forma '/nombre': mencionar `react-build-resolver` no cuenta.
  const missing = targets.filter(t => !surfaces.some(s => s.includes('/' + t)))
  if (missing.length) return { ok: false, detail: missing.length + '/' + targets.length + ' fuera del router: /' + missing.join(', /') }
  return { ok: true, detail: targets.length + '/' + targets.length + ' en el router' }
}

/** El router es lo unico que se carga en CADA despacho y crecio a 28 KB sin
 *  que nada lo mirara: el recorte se ve verde aunque borre una fila, porque el
 *  archivo sigue siendo markdown valido y el destino se vuelve inalcanzable.
 *  E12 delega en build-router-rows.js --check (presupuesto + filas congeladas +
 *  skills sin fila) para que el mismo criterio no viva en dos lugares. */
function kRouter(c) {
  try {
    const out = execFileSync(
      process.execPath,
      [path.join(ROOT, '.opencode', 'bin', 'build-router-rows.js'), '--check'],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    )
    return { ok: true, detail: String(out).trim().replace(/^OK\s+/, '') }
  } catch (e) {
    const out = String((e.stdout || '') + (e.stderr || '')).trim().split(/\r?\n/)
    const last = out[out.length - 1] || 'sin salida'
    return { ok: false, detail: last.replace(/^FAIL\s+/, '').slice(0, 220) }
  }
}

/** `router-detail` es el artefacto on-demand que contiene el protocolo completo.
 *  Tiene techo propio (6.000 B) porque si crece, el ahorro del router se
 *  evapora cuando se carga. Sin gate, nadie lo mira (mismo defecto que E12). */
function kRouterDetail(c) {
  const f = path.join(ROOT, '.agents', 'skills', 'router-detail', 'SKILL.md')
  let b
  try {
    // Canonical size (LF): a CRLF checkout must not spend the 6.000 B ceiling.
    b = Buffer.byteLength(fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'), 'utf8')
  } catch (e) { return { ok: false, detail: 'no existe router-detail/SKILL.md' } }
  const max = (c.maxBytes != null) ? c.maxBytes : 6000
  return { ok: b <= max, detail: b + ' B (max ' + max + ')' }
}

/** El catalogo de MCPs opcionales roto no rompe ningun test: `/mcp-on` escribe
 *  opencode.json y el servidor muere en el siguiente boot con un 404 de npm.
 *  E29 delega en verify-mcp-catalog.js --check (offline, contra el snapshot
 *  versionado) para que el mismo criterio no viva en dos lugares. */
function kMcpCatalog(c) {
  const cli = path.join(ROOT, '.opencode', 'bin', 'verify-mcp-catalog.js')
  if (!fs.existsSync(cli)) return { ok: false, detail: 'no existe verify-mcp-catalog.js' }
  try {
    const out = execFileSync(process.execPath, [cli, '--check'], {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { ok: true, detail: String(out).trim().replace(/^verify-mcp-catalog:\s*/, '') }
  } catch (e) {
    const out = String((e.stdout || '') + (e.stderr || '')).trim().split(/\r?\n/)
    const first = out.find(l => /^\s*-\s+/.test(l)) || out[out.length - 1] || 'sin salida'
    return { ok: false, detail: first.trim().replace(/^-\s*/, '').slice(0, 220) }
  }
}

const KINDS = {
  files: kFiles,
  present: kPresent,
  absent: kAbsent,
  count: kCount,
  every: kEvery,
  heading: kHeading,
  orphan: kOrphan,
  metric: kMetric,
  chain: kChain,
  routed: kRouted,
  router: kRouter,
  'router-detail': kRouterDetail,
  'mcp-catalog': kMcpCatalog,
}

// ---------------------------------------------------------------------------
// dataset
// ---------------------------------------------------------------------------

function loadCases() {
  let names = []
  try { names = fs.readdirSync(CASES_DIR).filter(f => f.endsWith('.json')) }
  catch { return { cases: [], error: 'no existe el directorio evals/cases' } }
  const cases = []
  const errors = []
  for (const n of names) {
    const raw = read(path.join(CASES_DIR, n))
    if (raw === null) { errors.push(n + ': ilegible'); continue }
    let data
    try { data = JSON.parse(raw) } catch (e) { errors.push(n + ': JSON invalido (' + e.message + ')'); continue }
    // En la misma carpeta viven snapshots de datos (router-rows.json) que son
    // evidencia de un gate, no casos: se saltan si no son array ni traen id.
    if (!Array.isArray(data) && !data.id) continue
    const list = Array.isArray(data) ? data : [data]
    for (const c of list) {
      if (!c || !c.id || !c.kind) { errors.push(n + ': case sin id/kind'); continue }
      cases.push(c)
    }
  }
  return { cases, error: errors.length ? errors.join('; ') : null }
}

function run() {
  const { cases, error } = loadCases()
  if (error && !cases.length) {
    const msg = 'dataset ilegible: ' + error
    if (AS_JSON) console.log(JSON.stringify({ ok: false, error: msg, results: [], failures: 1 }))
    else console.log('EVAL-STATIC FAIL  ' + msg)
    process.exit(1)
  }

  for (const c of cases) {
    const fn = KINDS[c.kind]
    if (!fn) { record(c, false, 'kind desconocido: ' + c.kind); continue }
    let r
    try { r = fn(c) } catch (e) { r = { ok: false, detail: 'excepcion: ' + e.message } }
    record(c, r.ok !== false, r.detail)
  }

  const okCount = results.length - failures
  if (AS_JSON) {
    console.log(JSON.stringify({ ok: failures === 0, cases: results.length, failures, results }, null, 2))
  } else {
    if (!QUIET) for (const r of results) console.log('  ' + (r.ok ? 'PASS' : 'FAIL') + '  ' + r.id.padEnd(6) + ' ' + r.title + (r.detail ? '  [' + r.detail + ']' : ''))
    console.log('')
    console.log('eval-static: ' + okCount + '/' + results.length + ' cases passed | failures=' + failures)
    if (error) console.log('warning: ' + error)
  }
  process.exit(failures === 0 ? 0 : 1)
}

run()
