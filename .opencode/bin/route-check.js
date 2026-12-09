#!/usr/bin/env node
/**
 * route-check.js — the routing contract gate.
 *
 * wiring-test proves the pack is connected (W1-W8). It does NOT prove that the
 * destinations written in the dispatch surfaces still exist. That is how three
 * agents could be deleted, every gate stay green, and the router keep pointing
 * at names that no longer resolve.
 *
 * This gate treats routing as a contract:
 *
 *   C1  router/SKILL.md table destinations resolve
 *   C2  commands/route.md destinations resolve (commands, agents, skills)
 *   C3  manual/ROUTE.md agent column resolves
 *   C4  manual/COMMANDS.md command + agent columns resolve
 *   C5  every command frontmatter `agent:` resolves
 *   C6  AGENTS_INDEX lists exactly the agents on disk (no drift, Total matches)
 *   C7  skills/INDEX lists exactly the skills on disk (no drift, Total matches)
 *   C8  evals/cases/router-rows.json targets resolve and its budget holds
 *
 * Resolution accepts: agent files, skill dirs with SKILL.md, command files,
 * and the builtin agent names. Anything else is a dangling destination.
 *
 * Master-pack gate: filtered installs prune routing surfaces, so this runs in
 * CI on the pack, not inside every installed project.
 *
 *   node .opencode/bin/route-check.js
 *   node .opencode/bin/route-check.js --json
 *
 * Exit 1 on any unresolved destination or stale index.
 */

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const AGENTS_DIR = path.join(ROOT, '.opencode', 'agents')
const COMMANDS_DIR = path.join(ROOT, '.opencode', 'commands')
const SKILLS_DIR = path.join(ROOT, '.agents', 'skills')
const ROUTER = path.join(SKILLS_DIR, 'router', 'SKILL.md')
const ROUTE_CMD = path.join(COMMANDS_DIR, 'route.md')
const ROUTE_MD = path.join(ROOT, '.opencode', 'manual', 'ROUTE.md')
const COMMANDS_MD = path.join(ROOT, '.opencode', 'manual', 'COMMANDS.md')
const AGENTS_INDEX = path.join(ROOT, '.opencode', 'AGENTS_INDEX.md')
const SKILLS_INDEX = path.join(SKILLS_DIR, 'INDEX.md')
const ROUTER_ROWS = path.join(ROOT, 'evals', 'cases', 'router-rows.json')

const BUILTIN = ['build', 'plan', 'general', 'explore', 'compaction', 'title', 'task', 'session']

const asJson = process.argv.includes('--json')
const results = []
let failures = 0

function check(id, label, fn) {
  let ok = true
  let detail = ''
  try {
    const r = fn()
    if (r && typeof r === 'object') { ok = r.ok !== false; detail = r.detail || '' }
    else if (typeof r === 'string') detail = r
  } catch (e) {
    ok = false
    detail = 'exception: ' + e.message
  }
  if (!ok) failures++
  results.push({ id, label, ok, detail })
}

const read = (p) => { try { return fs.readFileSync(p, 'utf8') } catch { return null } }
const listMd = (d) => { try { return fs.readdirSync(d).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3)) } catch { return [] } }
const listSkills = () => {
  try {
    return fs.readdirSync(SKILLS_DIR).filter(d => fs.existsSync(path.join(SKILLS_DIR, d, 'SKILL.md')))
  } catch { return [] }
}

const AGENTS = listMd(AGENTS_DIR)
const COMMANDS = listMd(COMMANDS_DIR)
const SKILLS = listSkills()

const KIND = new Map()
for (const b of BUILTIN) KIND.set(b, 'builtin')
for (const a of AGENTS) KIND.set(a, 'agent')
for (const s of SKILLS) KIND.set(s, 'skill')
for (const c of COMMANDS) KIND.set(c, 'command')

/** Split a markdown table row on unescaped pipes. */
function cells(line) {
  const s = line.replace(/^\s*\|/, '').replace(/\|\s*$/, '')
  const out = []
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue }
    if (ch === '|') { out.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  out.push(cur.trim())
  return out
}

const isSeparator = (line) => /^\s*\|?[\s:|-]+\|?\s*$/.test(line)
const isRow = (line) => /^\s*\|/.test(line) && !isSeparator(line)
const tick = (s) => [...String(s).matchAll(/`([^`]+)`/g)].map(m => m[1].trim())

function usable(token) {
  if (!token) return false
  if (token.length > 80) return false
  if (/[<>{}*?]/.test(token)) return false
  if (/[\s]/.test(token)) return false
  if (/\.md$/i.test(token)) return false
  if (/^mode:/.test(token)) return false
  if (/^(https?:|file:)/.test(token)) return false
  return true
}

/** name -> kind, or null when it does not resolve. */
function resolve(token) {
  if (!usable(token)) return 'skip'
  const name = token.startsWith('/') ? token.slice(1) : token
  if (!name) return 'skip'
  return KIND.get(name) || null
}

function scanRows(file, pick, label) {
  const text = read(file)
  if (text === null) return { ok: false, detail: 'no existe ' + path.relative(ROOT, file) }
  const bad = []
  let seen = 0
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!isRow(line)) continue
    for (const token of pick(cells(line), line)) {
      const kind = resolve(token)
      if (kind === 'skip') continue
      seen++
      if (kind === null) bad.push(label + ':' + (i + 1) + ' `' + token + '`')
    }
  }
  return {
    ok: bad.length === 0,
    detail: bad.length === 0
      ? seen + ' destinos resueltos'
      : bad.length + ' sin resolver: ' + bad.slice(0, 8).join(', '),
  }
}

// ---------------------------------------------------------------------------
// C1 — router table: last column is the destination list
// ---------------------------------------------------------------------------
check('C1', 'router/SKILL.md destinos', () =>
  scanRows(ROUTER, (c) => tick(c[c.length - 1]), 'router/SKILL.md'))

// ---------------------------------------------------------------------------
// C2 — /route command: commands, agents and skills in the last column
// ---------------------------------------------------------------------------
check('C2', 'commands/route.md destinos', () =>
  scanRows(ROUTE_CMD, (c) => tick(c[c.length - 1]), 'commands/route.md'))

// ---------------------------------------------------------------------------
// C3 — manual/ROUTE.md: first column is the agent name
// ---------------------------------------------------------------------------
check('C3', 'manual/ROUTE.md agentes', () =>
  scanRows(ROUTE_MD, (c) => tick(c[0]), 'manual/ROUTE.md'))

// ---------------------------------------------------------------------------
// C4 — manual/COMMANDS.md: first column command, last column agent
// ---------------------------------------------------------------------------
check('C4', 'manual/COMMANDS.md comandos y agentes', () => {
  const text = read(COMMANDS_MD)
  if (text === null) return { ok: false, detail: 'no existe manual/COMMANDS.md' }
  const bad = []
  let seen = 0
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    if (!isRow(lines[i])) continue
    const c = cells(lines[i])
    if (c.length < 3) continue // nota suelta, no fila de tabla
    if (c[0] === 'Comando' || c[0] === 'Command') continue
    for (const cmd of tick(c[0])) {
      if (!cmd.startsWith('/')) continue
      seen++
      if (!COMMANDS.includes(cmd.slice(1))) bad.push('L' + (i + 1) + ' ' + cmd)
    }
    const agentCell = c[c.length - 1].replace(/`/g, '')
    // Una celda de agente valida es un unico identificador. Las notas
    // historicas ("_(removed in 1.1: ...)_") viven en la misma columna y no
    // son destinos.
    if (!/^[a-z0-9][a-z0-9-]*$/.test(agentCell)) continue
    seen++
    if (!KIND.has(agentCell) || KIND.get(agentCell) === 'skill' || KIND.get(agentCell) === 'command') {
      bad.push('L' + (i + 1) + ' agent=' + agentCell)
    }
  }
  return {
    ok: bad.length === 0,
    detail: bad.length === 0 ? seen + ' referencias resueltas' : bad.length + ' sin resolver: ' + bad.slice(0, 8).join(', '),
  }
})

// ---------------------------------------------------------------------------
// C5 — command frontmatter agents
// ---------------------------------------------------------------------------
check('C5', 'commands -> agent', () => {
  const bad = []
  for (const c of COMMANDS) {
    const t = read(path.join(COMMANDS_DIR, c + '.md')) || ''
    const m = t.match(/^agent:\s*([^\s\r\n]+)/m)
    if (!m) continue
    const name = m[1].replace(/[`'"]/g, '')
    if (!KIND.has(name) || KIND.get(name) === 'skill' || KIND.get(name) === 'command') {
      bad.push('/' + c + ' -> ' + name)
    }
  }
  return { ok: bad.length === 0, detail: bad.length === 0 ? COMMANDS.length + ' comandos' : bad.join(', ') }
})

// ---------------------------------------------------------------------------
// C6 — AGENTS_INDEX vs disk
// ---------------------------------------------------------------------------
check('C6', 'AGENTS_INDEX sincronizado', () => {
  const text = read(AGENTS_INDEX)
  if (text === null) return { ok: false, detail: 'no existe AGENTS_INDEX.md' }
  const listed = new Set()
  for (const line of text.split(/\r?\n/)) {
    if (!isRow(line)) continue
    for (const token of tick(cells(line)[0])) listed.add(token)
  }
  for (const t of [...listed]) if (!AGENTS.includes(t)) listed.delete(t)
  const missing = AGENTS.filter(a => !listed.has(a))
  const extra = [...listed].filter(a => !AGENTS.includes(a))
  const total = (text.match(/\*\*Total\*\*:\s*(\d+)\s+agents/) || [])[1]
  const countOk = total !== undefined && Number(total) === AGENTS.length
  const ok = missing.length === 0 && extra.length === 0 && countOk
  return {
    ok,
    detail: ok ? AGENTS.length + ' agentes, Total=' + total
      : [
        missing.length ? 'faltan: ' + missing.slice(0, 6).join(',') : '',
        extra.length ? 'sobran: ' + extra.slice(0, 6).join(',') : '',
        countOk ? '' : 'Total=' + total + ' != ' + AGENTS.length,
        'regenera: node .opencode/bin/build-agents-index.js',
      ].filter(Boolean).join(' | '),
  }
})

// ---------------------------------------------------------------------------
// C7 — skills/INDEX vs disk
// ---------------------------------------------------------------------------
check('C7', 'skills/INDEX sincronizado', () => {
  const text = read(SKILLS_INDEX)
  if (text === null) return { ok: false, detail: 'no existe skills/INDEX.md' }
  const listed = new Set()
  for (const line of text.split(/\r?\n/)) {
    if (!isRow(line)) continue
    for (const token of tick(cells(line)[0])) {
      if (SKILLS.includes(token)) listed.add(token)
    }
  }
  const missing = SKILLS.filter(s => !listed.has(s))
  const total = (text.match(/\*\*Total\*\*:\s*(\d+)\s+skills/) || [])[1]
  const countOk = total !== undefined && Number(total) === SKILLS.length
  const ok = missing.length === 0 && countOk
  return {
    ok,
    detail: ok ? SKILLS.length + ' skills, Total=' + total
      : [
        missing.length ? 'faltan: ' + missing.slice(0, 6).join(',') : '',
        countOk ? '' : 'Total=' + total + ' != ' + SKILLS.length,
        'regenera: node .opencode/bin/build-skills-index.js',
      ].filter(Boolean).join(' | '),
  }
})

// ---------------------------------------------------------------------------
// C8 — router-rows snapshot: targets, coverage, budget
// ---------------------------------------------------------------------------
check('C8', 'evals/cases/router-rows.json', () => {
  let j
  try { j = JSON.parse(read(ROUTER_ROWS) || '') } catch (e) { return { ok: false, detail: 'JSON ilegible: ' + e.message } }
  const bad = []
  for (const row of j.rows || []) {
    for (const t of row.targets || []) {
      const kind = resolve(t)
      if (kind === null) bad.push(t + ' <- "' + row.triggers + '"')
    }
  }
  // Snapshot shape: skillsOnDisk is a COUNT, skillsCovered is the array.
  const onDisk = typeof j.skillsOnDisk === 'number' ? j.skillsOnDisk : -1
  const covered = Array.isArray(j.skillsCovered) ? j.skillsCovered : []
  const missingDisk = onDisk === SKILLS.length ? [] : ['snapshot=' + onDisk + ' disco=' + SKILLS.length]
  const coverBad = covered.filter(s => !SKILLS.includes(s))
  const budgetOk = typeof j.bytes === 'number' && typeof j.maxBytes === 'number' && j.bytes <= j.maxBytes
  const ok = bad.length === 0 && missingDisk.length === 0 && coverBad.length === 0 && budgetOk
  return {
    ok,
    detail: ok
      ? (j.rows || []).length + ' filas, ' + covered.length + '/' + SKILLS.length + ' skills, ' + j.bytes + '/' + j.maxBytes + ' B'
      : [
        bad.length ? 'destinos: ' + bad.slice(0, 5).join(',') : '',
        missingDisk.length ? 'skillsOnDisk: ' + missingDisk[0] : '',
        coverBad.length ? 'covered inexistente: ' + coverBad.slice(0, 5).join(',') : '',
        budgetOk ? '' : 'presupuesto ' + j.bytes + ' > ' + j.maxBytes,
        'regenera: node .opencode/bin/build-router-rows.js --write',
      ].filter(Boolean).join(' | '),
  }
})

// ---------------------------------------------------------------------------
if (asJson) {
  process.stdout.write(JSON.stringify({ agents: AGENTS.length, skills: SKILLS.length, commands: COMMANDS.length, failures, results }, null, 2) + '\n')
} else {
  console.log('route-check: routing contract\n')
  for (const r of results) {
    console.log('  ' + (r.ok ? 'PASS' : 'FAIL') + '  ' + r.id.padEnd(3) + ' ' + r.label + '  [' + r.detail + ']')
  }
  console.log('')
  console.log('  agents=' + AGENTS.length + ' skills=' + SKILLS.length + ' commands=' + COMMANDS.length)
  console.log('  ' + (failures === 0 ? 'ROUTING OK' : 'ROUTING BROKEN (' + failures + ')'))
}

process.exit(failures === 0 ? 0 : 1)
