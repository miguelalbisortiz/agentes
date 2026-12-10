#!/usr/bin/env node
/**
 * verify-mcp-catalog — offline gate for `.opencode/mcp.optional.json`.
 *
 * Why this exists: the optional MCP catalog shipped packages that no longer
 * exist on npm (`@modelcontextprotocol/server-sentry`, `@modelcontextprotocol/
 * server-fetch`, `@stripe/mcp-server`, ...) and others already deprecated and
 * archived (`server-github`, `server-postgres`, `server-slack`, ...). `/mcp-on`
 * happily patched opencode.json and the server died at the next boot with an
 * npm 404, which reads as "the pack is broken" rather than "this package is
 * gone". Nothing in the battery looked at the catalog, so it rotted silently.
 *
 * Design mirrors `verify-lockfile.js`: the network is used ONLY by `--update`,
 * which writes `.opencode/mcp-catalog.json`. `--check` (the CI/eval path) is
 * fully offline and deterministic: every package must exist in the snapshot,
 * every pinned version must have been confirmed, no entry may be deprecated,
 * every remote endpoint must have answered when the snapshot was taken, and the
 * snapshot itself may not be older than --max-age-days.
 *
 * Usage:
 *   node .opencode/bin/verify-mcp-catalog.js            # check (offline)
 *   node .opencode/bin/verify-mcp-catalog.js --json     # machine output
 *   node .opencode/bin/verify-mcp-catalog.js --update   # refresh snapshot (network)
 *   node .opencode/bin/verify-mcp-catalog.js --max-age-days 365 --check
 *
 * Exit: 0 clean | 1 problems or unreadable input | 2 network/update failure.
 */

'use strict'

const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', '..')
const TEMPLATE = path.join(ROOT, '.opencode', 'mcp.optional.json')
const SNAPSHOT = path.join(ROOT, '.opencode', 'mcp-catalog.json')
const SCHEMA_VERSION = 1
const DEFAULT_MAX_AGE_DAYS = 180
// Endpoint answered but wants auth / rejects this verb: the server exists, which
// is what the snapshot is proving. 404 means the URL is wrong and must fail.
const LIVE_HTTP = new Set([200, 204, 400, 401, 403, 405, 406, 426])

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const update = args.includes('--update')
const ageIdx = args.indexOf('--max-age-days')
const maxAgeDays = ageIdx >= 0 ? Number(args[ageIdx + 1]) : DEFAULT_MAX_AGE_DAYS

function fail(msg, code = 1) {
  if (asJson) console.log(JSON.stringify({ ok: false, error: msg }, null, 2))
  else console.error('\n  error: ' + msg + '\n')
  process.exit(code)
}

function readJson(file, label, optional = false) {
  if (!fs.existsSync(file)) {
    if (optional) return null
    fail(`${label} not found: ${path.relative(ROOT, file)}`)
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    fail(`invalid JSON in ${label}: ${e.message}`)
  }
}

function entries(template) {
  const list = template && template.optional_mcps
  if (!Array.isArray(list)) fail('mcp.optional.json has no optional_mcps array')
  return list
}

function isSemver(v) {
  return /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(v)
}

/** Pull the version out of a command token for a given package. */
function pinnedVersion(entry) {
  const pkg = entry.package
  const tokens = Array.isArray(entry.command) ? entry.command : []
  const hits = tokens.filter((t) => typeof t === 'string' && (t === pkg || t.startsWith(pkg + '@')))
  if (hits.length === 0) return { ok: false, why: `command does not reference ${pkg}` }
  if (hits.includes(pkg)) return { ok: false, why: `${pkg} is not pinned (use ${pkg}@x.y.z)` }
  const token = hits.find((t) => t.startsWith(pkg + '@'))
  const version = token.slice(pkg.length + 1)
  if (!isSemver(version)) return { ok: false, why: `${pkg} uses a non-exact version "${version}"` }
  return { ok: true, version }
}

function urlsInEntry(entry) {
  const out = new Set()
  if (entry.url) out.add(entry.url)
  for (const t of entry.command || []) {
    if (typeof t === 'string' && /^https:\/\//.test(t)) out.add(t)
  }
  return [...out]
}

function check() {
  const template = readJson(TEMPLATE, 'mcp.optional.json')
  const snap = readJson(SNAPSHOT, 'mcp-catalog.json')
  const list = entries(template)
  const problems = []
  const seen = new Set()

  if (snap.schema_version !== SCHEMA_VERSION) {
    problems.push(`snapshot schema_version ${snap.schema_version} != ${SCHEMA_VERSION}`)
  }
  const generated = Date.parse(snap.generatedAt || '')
  if (!Number.isFinite(generated)) {
    problems.push('snapshot has no valid generatedAt')
  } else if (Number.isFinite(maxAgeDays)) {
    const ageDays = (Date.now() - generated) / 86400000
    if (ageDays > maxAgeDays) {
      problems.push(`snapshot is ${ageDays.toFixed(0)} days old (max ${maxAgeDays}); run --update`)
    }
  }

  const packages = snap.packages || {}
  const remotes = snap.remotes || {}

  for (const entry of list) {
    const name = entry.name
    if (!name) { problems.push('entry without name'); continue }
    if (seen.has(name)) problems.push(`${name}: duplicate entry`)
    seen.add(name)

    const type = entry.type || 'local'
    const envKeys = new Set(Object.keys(entry.env || {}))

    // Every ${VAR} used by the command must exist in env, or the child cannot
    // resolve it and the server starts with an empty credential.
    for (const t of entry.command || []) {
      if (typeof t !== 'string') continue
      for (const m of t.matchAll(/\$\{([A-Z_][A-Z0-9_]*)\}/g)) {
        if (!envKeys.has(m[1])) problems.push(`${name}: command uses \${${m[1]}} but env does not declare it`)
      }
    }

    if (type === 'remote') {
      if (!entry.url || !/^https:\/\//.test(entry.url)) {
        problems.push(`${name}: remote entry needs an absolute https url`)
      } else {
        const r = remotes[entry.url]
        if (!r) problems.push(`${name}: ${entry.url} is not in the snapshot (run --update)`)
        else if (!LIVE_HTTP.has(r.status)) problems.push(`${name}: ${entry.url} last answered HTTP ${r.status}`)
      }
      continue
    }

    if (!entry.package) { problems.push(`${name}: local entry needs a package`); continue }

    const pkg = packages[entry.package]
    if (!pkg) {
      problems.push(`${name}: package ${entry.package} is not in the snapshot (missing or renamed on npm?)`)
      continue
    }
    if (pkg.deprecated) problems.push(`${name}: ${entry.package} is DEPRECATED on npm`)
    if (!pkg.latest) problems.push(`${name}: ${entry.package} has no latest version in the snapshot`)

    const pin = pinnedVersion(entry)
    if (!pin.ok) problems.push(`${name}: ${pin.why}`)
    else if (!pkg.versions || !pkg.versions[pin.version]) {
      problems.push(`${name}: ${entry.package}@${pin.version} was never confirmed on npm`)
    } else if (pin.version !== pkg.latest) {
      // Not an error: a deliberate pin behind latest is allowed, but it must be
      // visible so a stale version is a decision, not an accident.
      pkg._behind = pkg._behind || []
      pkg._behind.push(`${name}@${pin.version} (latest ${pkg.latest})`)
    }

    for (const u of urlsInEntry(entry)) {
      if (!remotes[u]) problems.push(`${name}: ${u} is not in the snapshot (run --update)`)
      else if (!LIVE_HTTP.has(remotes[u].status)) problems.push(`${name}: ${u} last answered HTTP ${remotes[u].status}`)
    }
  }

  const behind = []
  for (const [pkgName, meta] of Object.entries(packages)) {
    if (meta._behind) { behind.push(...meta._behind); delete meta._behind }
  }

  if (asJson) {
    console.log(JSON.stringify({
      ok: problems.length === 0,
      entries: list.length,
      packages: Object.keys(packages).length,
      remotes: Object.keys(remotes).length,
      generatedAt: snap.generatedAt,
      behindLatest: behind,
      problems,
    }, null, 2))
  } else if (problems.length) {
    console.log('\nverify-mcp-catalog: FAIL')
    for (const p of problems) console.log('  - ' + p)
    console.log('')
  } else {
    const age = Number.isFinite(generated) ? ((Date.now() - generated) / 86400000).toFixed(0) : '?'
    console.log(`verify-mcp-catalog: CLEAN (${list.length} optional MCPs, ${Object.keys(packages).length} packages, ${Object.keys(remotes).length} endpoints, snapshot ${age}d old)`)
    if (behind.length) console.log(`  note: pinned behind latest (allowed): ${behind.join(', ')}`)
  }

  process.exit(problems.length === 0 ? 0 : 1)
}

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'opencode-pack-mcp-catalog' } })
  return res
}

async function updateSnapshot() {
  const template = readJson(TEMPLATE, 'mcp.optional.json')
  const list = entries(template)
  const prev = fs.existsSync(SNAPSHOT) ? readJson(SNAPSHOT, 'mcp-catalog.json') : { packages: {}, remotes: {} }

  const packages = {}
  const remotes = {}
  const failures = []

  const uniquePkgs = [...new Set(list.filter((e) => e.package).map((e) => e.package))]
  for (const pkg of uniquePkgs) {
    const url = 'https://registry.npmjs.org/' + pkg.replace('/', '%2F')
    let meta
    try {
      const res = await getJson(url)
      if (!res.ok) { failures.push(`${pkg}: HTTP ${res.status}`); continue }
      meta = await res.json()
    } catch (e) { failures.push(`${pkg}: ${e.message}`); continue }

    const latest = meta['dist-tags'] && meta['dist-tags'].latest
    if (!latest) { failures.push(`${pkg}: no dist-tags.latest`); continue }
    const versions = {}
    const pins = new Set(list.filter((e) => e.package === pkg).map((e) => {
      const p = pinnedVersion(e)
      return p.ok ? p.version : null
    }).filter(Boolean))
    pins.add(latest)
    for (const v of pins) {
      if (meta.versions && meta.versions[v]) { versions[v] = true; continue }
      // A version removed from the packument (unpublished) is exactly what this
      // gate must catch, so confirm it explicitly before trusting the snapshot.
      try {
        const res = await getJson(url + '/' + encodeURIComponent(v))
        if (res.ok) versions[v] = true
        else failures.push(`${pkg}@${v}: HTTP ${res.status}`)
      } catch (e) { failures.push(`${pkg}@${v}: ${e.message}`) }
    }
    packages[pkg] = {
      latest,
      publishedAt: (meta.time && meta.time[latest]) || null,
      deprecated: Boolean(meta.versions && meta.versions[latest] && meta.versions[latest].deprecated),
      versions,
    }
  }

  const urls = new Set()
  for (const e of list) for (const u of urlsInEntry(e)) urls.add(u)
  for (const u of urls) {
    try {
      const res = await fetch(u, {
        method: 'GET',
        headers: { accept: 'application/json, text/event-stream', 'user-agent': 'opencode-pack-mcp-catalog' },
        redirect: 'manual',
      })
      remotes[u] = { status: res.status, checkedAt: new Date().toISOString() }
      if (!LIVE_HTTP.has(res.status)) failures.push(`${u}: HTTP ${res.status}`)
    } catch (e) {
      failures.push(`${u}: ${e.message}`)
    }
  }

  if (failures.length) {
    if (asJson) console.log(JSON.stringify({ ok: false, failures }, null, 2))
    else { console.log('\nverify-mcp-catalog --update: FAILED (snapshot not written)'); for (const f of failures) console.log('  - ' + f); console.log('') }
    process.exit(2)
  }

  const snap = {
    schema_version: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    registry: 'https://registry.npmjs.org',
    note: 'Generated by verify-mcp-catalog.js --update. Do not hand-edit; --check is offline.',
    packages,
    remotes,
  }
  fs.writeFileSync(SNAPSHOT, JSON.stringify(snap, null, 2) + '\n', 'utf8')
  const behind = Object.entries(packages).filter(([, m]) => Object.keys(m.versions).some((v) => v !== m.latest))
  if (asJson) console.log(JSON.stringify({ ok: true, packages: Object.keys(packages).length, remotes: Object.keys(remotes).length, generatedAt: snap.generatedAt }, null, 2))
  else {
    console.log(`verify-mcp-catalog --update: OK (${Object.keys(packages).length} packages, ${Object.keys(remotes).length} endpoints)`)
    for (const [p, m] of behind) console.log(`  pinned behind latest: ${p} ${Object.keys(m.versions).filter(v => v !== m.latest).join(',')} < ${m.latest}`)
  }
  void prev
}

if (update) updateSnapshot().catch((e) => fail(e.message, 2))
else check()
