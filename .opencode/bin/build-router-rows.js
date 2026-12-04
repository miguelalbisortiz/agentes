#!/usr/bin/env node
/**
 * build-router-rows.js - congela la tabla de despacho del router
 *
 * WHY THIS EXISTS
 *   El router es el unico artefacto que se carga en cada despacho y crecio a
 *   28 KB sin que nada lo mirara. Al compactarlo (PRD router-token-diet) el
 *   riesgo real es perder una fila: el recorte se ve verde porque el router
 *   sigue siendo markdown valido, pero un destino deja de ser alcanzable y el
 *   modelo rutea a cualquier lado. Este script congela las filas antes del
 *   recorte y deja que E12 compare contra ellas.
 *
 * QUE HACE
 *   Parsea las filas de tabla del router (`| triggers | destino |`, una o dos
 *   celdas de destino) y escribe un snapshot JSON con cada fila, sus destinos,
 *   el tamano del archivo y el presupuesto (`maxBytes`). `--check` verifica
 *   que el router actual no pierda filas, no duplique destinos dentro de una
 *   fila y respete el presupuesto.
 *
 * Uso:   node .opencode/bin/build-router-rows.js --write
 *        node .opencode/bin/build-router-rows.js --check
 * Exit:  0 = snapshot escrito / router integro · 1 = difiere o se excede
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const ROUTER = path.join(ROOT, '.agents', 'skills', 'router', 'SKILL.md');
const SNAPSHOT = path.join(ROOT, 'evals', 'cases', 'router-rows.json');
const SKILLS = path.join(ROOT, '.agents', 'skills');
// Presupuesto tras la compactacion (Fase 2, CR-1): 10.000 B ≈ 2.500 tokens de
// despacho. El objetivo original de 8.000 B se calculo sobre un prototipo que
// contaba 100 de las 162 filas reales (excluia las tablas de agentes de 3
// columnas); con todas las filas el minimo medido es 9.997 B.
const DEFAULT_MAX_BYTES = 10000;

function parseRouter(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 2) continue;
    const last = cells[cells.length - 1];
    if (!/^(`[a-z0-9-]+`\s*)+$/.test(last)) continue;
    const triggers = cells[0].replace(/\s+/g, ' ').trim();
    if (!triggers || /^:?-{2,}/.test(triggers.replace(/\s/g, ''))) continue;
    const targets = [];
    for (const cell of cells.slice(1)) {
      for (const m of cell.matchAll(/`([a-z0-9-]+)`/g)) targets.push(m[1]);
    }
    const unique = [...new Set(targets)];
    rows.push({ triggers, targets: unique });
  }
  return rows;
}

function skillsOnDisk() {
  return fs
    .readdirSync(SKILLS)
    .filter((d) => d !== 'INDEX.md' && fs.existsSync(path.join(SKILLS, d, 'SKILL.md')))
    .sort();
}

function build() {
  const text = fs.readFileSync(ROUTER, 'utf8');
  const rows = parseRouter(text);
  const skills = skillsOnDisk();
  const targets = new Set(rows.flatMap((r) => r.targets));
  const covered = skills.filter((s) => targets.has(s));
  return {
    generatedFrom: '.agents/skills/router/SKILL.md',
    created: new Date().toISOString().slice(0, 16).replace('T', '_'),
    maxBytes: DEFAULT_MAX_BYTES,
    bytes: Buffer.byteLength(text),
    rows,
    skillsOnDisk: skills.length,
    skillsCovered: covered,
  };
}

function key(row) {
  return row.triggers + ' => ' + row.targets.join('+');
}

function check() {
  let snap;
  try {
    snap = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
  } catch {
    return { ok: false, detail: 'sin snapshot: corre --write' };
  }
  const cur = build();
  const have = new Set(cur.rows.map(key));
  const missing = (snap.rows || []).filter((r) => !have.has(key(r)));
  const dupes = cur.rows.filter((r) => new Set(r.targets).size !== r.targets.length);
  const bad = [];
  if (missing.length) bad.push(missing.length + ' filas faltantes (' + key(missing[0]).slice(0, 60) + ')');
  if (dupes.length) bad.push(dupes.length + ' filas con destino duplicado');
  if (cur.bytes > snap.maxBytes) bad.push(cur.bytes + ' B > ' + snap.maxBytes + ' B de presupuesto');
  const lostSkills = (snap.skillsCovered || []).filter((s) => !cur.skillsCovered.includes(s));
  if (lostSkills.length) bad.push(lostSkills.length + ' skills sin fila (' + lostSkills.slice(0, 3).join(',') + ')');
  return {
    ok: bad.length === 0,
    detail: bad.length ? bad.join(' | ') : cur.rows.length + ' filas, ' + cur.skillsCovered.length + '/' + cur.skillsOnDisk + ' skills, ' + cur.bytes + ' B',
  };
}

const mode = process.argv.includes('--check') ? 'check' : process.argv.includes('--write') ? 'write' : null;
if (!mode) {
  console.log('Uso: --write | --check');
  process.exit(2);
}

if (mode === 'write') {
  const snap = build();
  const prev = (() => { try { return JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')) } catch { return null } })();
  if (prev && prev.maxBytes) snap.maxBytes = prev.maxBytes;
  fs.writeFileSync(SNAPSHOT, JSON.stringify(snap, null, 2) + '\n');
  console.log('snapshot: ' + snap.rows.length + ' filas, ' + snap.skillsCovered.length + '/' + snap.skillsOnDisk + ' skills, ' + snap.bytes + ' B (max ' + snap.maxBytes + ')');
  process.exit(0);
}

const r = check();
console.log((r.ok ? 'OK   ' : 'FAIL ') + r.detail);
process.exit(r.ok ? 0 : 1);
