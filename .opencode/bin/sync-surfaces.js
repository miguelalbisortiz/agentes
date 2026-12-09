#!/usr/bin/env node
/**
 * sync-surfaces.js — regenerate (or verify) every derived surface in order.
 *
 * The pack has six dispatch surfaces that must agree: router, /route, ROUTE.md,
 * COMMANDS.md, AGENTS_INDEX and skills/INDEX, plus the router-rows snapshot and
 * the counts blocks. Editing an agent by hand and forgetting one of them is the
 * failure mode this command removes.
 *
 *   node .opencode/bin/sync-surfaces.js          # write + verify
 *   node .opencode/bin/sync-surfaces.js --check  # verify only (CI)
 *
 * Write order matters:
 *   1. indexes are regenerated from disk
 *   2. the router snapshot is rebuilt from router/SKILL.md
 *   3. counts blocks are refreshed (auto-discovery; see counts.js)
 *   4. the lock is re-pinned LAST, after every content change
 *   5. route-check proves the result resolves and is not stale
 */

const path = require('path')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..', '..')
const BIN = __dirname
const checkOnly = process.argv.includes('--check')

const steps = checkOnly
  ? [
    ['route-check.js', []],
    ['build-agents-index.js', ['--check']],
    ['build-skills-index.js', ['--check']],
    ['build-router-rows.js', ['--check']],
    ['counts.js', ['--check']],
    ['verify-lockfile.js', ['--check']],
  ]
  : [
    ['build-agents-index.js', []],
    ['build-skills-index.js', []],
    ['build-router-rows.js', ['--write']],
    ['counts.js', ['--update']],
    ['verify-lockfile.js', ['--fix']],
    ['route-check.js', []],
    ['build-agents-index.js', ['--check']],
    ['build-skills-index.js', ['--check']],
  ]

console.log('sync-surfaces: ' + (checkOnly ? 'check' : 'write') + ' (' + steps.length + ' steps)\n')

let failed = 0
for (const [script, args] of steps) {
  const r = spawnSync(process.execPath, [path.join(BIN, script), ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  })
  const code = r.status === null ? -1 : r.status
  if (code !== 0) {
    failed++
    console.error('\n[sync-surfaces] FAILED: ' + script + ' ' + args.join(' ') + ' (exit ' + code + ')')
    if (checkOnly) break
  }
}

console.log('')
if (failed > 0) {
  console.error('sync-surfaces: ' + failed + ' step(s) failed')
  process.exit(1)
}
console.log('sync-surfaces: ' + (checkOnly ? 'ALL SURFACES CONSISTENT' : 'SURFACES REGENERATED + VERIFIED'))
