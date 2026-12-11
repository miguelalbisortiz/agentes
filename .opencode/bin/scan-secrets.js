#!/usr/bin/env node
/**
 * scan-secrets.js — zero-dep secret scanner for CI and local preflight.
 * Scans tracked files (default) for high-signal credential patterns.
 * Exit 0 = clean, 1 = findings or usage error.
 *
 * Usage:
 *   node .opencode/bin/scan-secrets.js          # tracked files (git ls-files)
 *   node .opencode/bin/scan-secrets.js --all    # full working tree (skips node_modules/.git)
 *   node .opencode/bin/scan-secrets.js --staged # staged files only
 *   node .opencode/bin/scan-secrets.js --json   # machine-readable
 *
 * Allowlist: .opencode/scan-secrets.allowlist
 *   one entry per line: "<path>" or "<path>::<ruleId>" or "<ruleId>::*"
 *   # comments ok. Built-in allowlist covers known pattern-definition/fixture files.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const args = new Set(process.argv.slice(2));
const JSON_OUT = args.has('--json');
const ALL = args.has('--all');
const STAGED = args.has('--staged');

const IGNORE_DIRS = new Set(['.git', 'node_modules', '.next', 'dist', 'build', '.turbo', '.cache', '.freebuff']);
const BINARY_EXT = new Set(['.png','.jpg','.jpeg','.gif','.webp','.ico','.pdf','.zip','.gz','.tgz','.woff','.woff2','.ttf','.eot','.mp4','.mp3','.wasm','.exe','.dll','.so','.dylib']);

// Password values that are documentation placeholders, not credentials.
// Kept deliberately small: `hunter2pass` or `s3cr3tP` must still be flagged.
const DSN_PLACEHOLDER = /^(?:password|passwd|pass|pwd|postgres|secret|user|username|token|changeme|example|dummy|placeholder|xxx+|\*+|\.\.\.)$/i;
function dsnIsPlaceholder(m) {
  const parsed = /^[a-z][a-z0-9+.-]*:\/\/([^@\/\s]+)@/i.exec(m);
  if (!parsed) return false;
  const userinfo = parsed[1];
  const at = userinfo.indexOf(':');
  const pw = at === -1 ? '' : userinfo.slice(at + 1);
  if (!pw) return true;
  if (/^(?:\$\{|\{\{|<|%)/.test(pw)) return true;
  if (DSN_PLACEHOLDER.test(pw)) return true;
  return pw.length < 6;
}

const RULES = [
  { id: 'aws-access-key',   desc: 'AWS access key',            re: /\bAKIA[0-9A-Z]{16}\b/g },
  { id: 'github-token',     desc: 'GitHub token',              re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/g },
  { id: 'gitlab-token',     desc: 'GitLab personal access token', re: /\bglpat-[A-Za-z0-9_-]{20,}\b/g },
  { id: 'notion-token',     desc: 'Notion integration token',   re: /\bntn_[A-Za-z0-9]{30,}\b/g },
  { id: 'openai-key',       desc: 'OpenAI/secret key',         re: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9]{20,}\b/g },
  { id: 'anthropic-key',    desc: 'Anthropic API key',         re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { id: 'slack-token',      desc: 'Slack token',               re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { id: 'stripe-secret',    desc: 'Stripe secret key',         re: /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/g },
  { id: 'google-api-key',   desc: 'Google API key',            re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { id: 'private-key',      desc: 'Private key block',         re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { id: 'jwt',              desc: 'JWT token',                 re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { id: 'connection-string', desc: 'DB connection string with embedded password', re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|amqps|mssql):\/\/[^\s\/@:]*:[^\s\/@]+@/gi, skip: dsnIsPlaceholder },
  { id: 'generic-secret',   desc: 'Hardcoded secret assignment', re: /\b(?:api[_-]?key|secret|password|passwd|token)\b\s*[:=]\s*["'](?!<|YOUR_|REPLACE_|CHANGEME|changeme|example|dummy|test|fake|xxx|\$\{|\{\{)[A-Za-z0-9_\-\/+]{12,}["']/gi },
];

// Files that define scanner/redactor patterns or carry deliberate fake fixtures.
const BUILTIN_ALLOW = new Set([
  '.opencode/bin/scan-secrets.js::*',
  '.opencode/scan-secrets.allowlist::*',
  '.opencode/plugins/redactor/rules.ts::*',
]);

function loadAllowlist() {
  const out = new Set(BUILTIN_ALLOW);
  const p = path.join(ROOT, '.opencode', 'scan-secrets.allowlist');
  if (!fs.existsSync(p)) return out;
  for (const raw of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    out.add(line.replace(/\\/g, '/'));
  }
  return out;
}
const ALLOW = loadAllowlist();

function gitFiles() {
  const cmd = STAGED ? 'git diff --cached --name-only --diff-filter=ACMR' : 'git ls-files';
  const out = execSync(cmd, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return out.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
}

function walk(dir, acc) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, acc);
    else if (ent.isFile()) acc.push(path.relative(ROOT, full).replace(/\\/g, '/'));
  }
  return acc;
}
function isGitRepo() {
  try { execSync('git rev-parse --is-inside-work-tree', { cwd: ROOT, stdio: ['ignore','pipe','ignore'] }); return true; }
  catch { return false; }
}
function listFiles() {
  try {
    if (ALL) return walk(ROOT, []);
    // Fresh installs may not be git repos; fall back to file walk so smoke-test still works.
    if (!STAGED && !isGitRepo()) {
      if (!JSON_OUT) console.error('scan-secrets: not a git repo; falling back to --all scan');
      return walk(ROOT, []);
    }
    return gitFiles();
  }
  catch (e) { console.error('scan-secrets: cannot list files: ' + e.message); process.exit(2); }
}
function isBinary(file) {
  return BINARY_EXT.has(path.extname(file).toLowerCase());
}
function allowed(file, ruleId) {
  if (ALLOW.has(file + '::' + ruleId)) return true;
  if (ALLOW.has(file + '::*')) return true;
  if (ALLOW.has(ruleId + '::*')) return true;
  return false;
}
function scanFile(file) {
  const abs = path.join(ROOT, file);
  let text;
  try { text = fs.readFileSync(abs, 'utf8'); } catch { return []; }
  if (text.indexOf('\u0000') !== -1) return [];
  const lines = text.split(/\r?\n/);
  const findings = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of RULES) {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(line))) {
        if (rule.skip && rule.skip(m[0])) continue;
        if (allowed(file, rule.id)) continue;
        const match = m[0].length > 120 ? m[0].slice(0, 40) + '...' + m[0].slice(-10) : m[0];
        findings.push({ file, line: i + 1, rule: rule.id, desc: rule.desc, match });
        if (!rule.re.global) break;
      }
    }
  }
  return findings;
}
function main() {
  const files = listFiles().filter(f => !isBinary(f));
  const findings = [];
  for (const f of files) findings.push(...scanFile(f));
  if (JSON_OUT) {
    console.log(JSON.stringify({ ok: findings.length === 0, files: files.length, findings }, null, 2));
  } else {
    if (findings.length === 0) {
      console.log('scan-secrets: CLEAN (' + files.length + ' files scanned)');
    } else {
      console.log('scan-secrets: ' + findings.length + ' finding(s) in ' + files.length + ' files\n');
      for (const x of findings) console.log('  ' + x.file + ':' + x.line + '  [' + x.rule + '] ' + x.desc + '  :: ' + x.match);
      console.log('\nFix: remove the secret, rotate it, or add a justified allowlist entry to .opencode/scan-secrets.allowlist');
    }
  }
  process.exit(findings.length === 0 ? 0 : 1);
}
main();
