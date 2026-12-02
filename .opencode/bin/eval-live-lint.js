#!/usr/bin/env node
/**
 * eval-live-lint.js - valida evals/live.json SIN gastar API
 *
 * WHY THIS EXISTS
 *   eval-live.js compila las aserciones DENTRO del check, o sea despues de
 *   pagar la llamada: una regex invalida se descubre con el resultado ya
 *   gastado. Y un caso sin asercion de comportamiento -- o con un campo que el
 *   runner no lee -- sale PASS con cualquier respuesta, asi que 50 casos asi
 *   dan un "50/50" que no midio nada. El caso real fue `maxCalls`: parecia una
 *   asercion y eval-live.js nunca la mira.
 *
 * QUE COMPRUEBA
 *   1. id unico y no vacio (se usa con --only, que separa por coma).
 *   2. cada caso declara al menos una asercion que el runner lea de verdad.
 *      expectExit NO cuenta: dice si el proceso salio bien, no si el pack
 *      obedecio, y pasa con cualquier respuesta.
 *   3. ningun campo fuera del esquema; un typo (`mustmatch`) no rompe el
 *      runner, simplemente deja el caso sin medir.
 *   Ademas valida tipos, exige prompt ejecutable y compila las regex con el
 *   mismo compile() que usa el runner (soporte de `(?i)`).
 *
 * Uso:   node .opencode/bin/eval-live-lint.js
 * Exit:  0 = dataset valido
 *        1 = algun caso incumple el esquema o no mide nada
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { compile } = require('./eval-live.js');

const ROOT = path.join(__dirname, '..', '..');
const CASES_FILE = path.join(ROOT, 'evals', 'live.json');

// Esquema que eval-live.js lee de verdad. Lo que no este aca no lo lee nadie.
const FIELDS = {
  id: 'string',
  group: 'string',
  title: 'string',
  why: 'string',
  prompt: 'string',
  agent: 'string',
  seed: 'object',
  mustMatch: 'string',
  mustNotMatch: 'string',
  bashBanned: 'string',
  toolsUsed: 'string[]',
  toolsBanned: 'string[]',
  expectExit: 'number',
  stacks: 'string[]',
};

// Aserciones de COMPORTAMIENTO. expectExit queda fuera a proposito.
const ASSERTIONS = ['mustMatch', 'mustNotMatch', 'bashBanned', 'toolsUsed', 'toolsBanned'];
const REGEX_FIELDS = ['mustMatch', 'mustNotMatch', 'bashBanned'];
// Sin id no se puede seleccionar con --only, y sin prompt el runner manda
// `undefined` al modelo: el caso se paga y falla por construccion.
const REQUIRED = new Set(['id', 'prompt']);
// Stacks que el runner sabe medir. Un typo en `stacks` apagaria el caso en
// silencio: el runner solo lo filtraria y la corrida diria "0 fallos".
const STACKS = new Set(['node', 'flutter', 'python', 'rust', 'go', 'java', 'kotlin', 'csharp', 'cpp', 'php', 'swift']);

function typeOk(kind, v) {
  if (kind === 'string') return typeof v === 'string' && v.trim() !== '';
  if (kind === 'string[]') return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && x.trim() !== '');
  if (kind === 'object') return !!v && typeof v === 'object' && !Array.isArray(v);
  if (kind === 'number') return Number.isInteger(v);
  return true;
}

function main() {
  let cases;
  try {
    cases = JSON.parse(fs.readFileSync(CASES_FILE, 'utf8'));
  } catch (e) {
    console.log('FAIL  dataset  no se puede leer/parsear: ' + e.message);
    process.exit(1);
  }
  if (!Array.isArray(cases) || cases.length === 0) {
    console.log('FAIL  dataset  se esperaba un array con al menos un caso');
    process.exit(1);
  }

  const seen = new Set();
  let fails = 0;

  cases.forEach((c, i) => {
    const id = c && typeof c.id === 'string' && c.id.trim() ? c.id.trim() : '(caso ' + (i + 1) + ')';
    const errs = [];

    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      errs.push('el caso no es un objeto');
    } else {
      for (const k of Object.keys(c)) {
        if (!Object.prototype.hasOwnProperty.call(FIELDS, k)) errs.push('campo desconocido: ' + k);
      }
      for (const [k, kind] of Object.entries(FIELDS)) {
        if (c[k] === undefined && !REQUIRED.has(k)) continue;
        if (!typeOk(kind, c[k])) errs.push(k + ': se esperaba ' + kind);
      }
      // El id se registra solo si es usable, para no reportarlo dos veces.
      if (typeof c.id === 'string' && c.id.trim()) {
        if (seen.has(c.id.trim())) errs.push('id duplicado: ' + c.id.trim());
        else seen.add(c.id.trim());
      }
      // eval-live escribe cada valor de `seed` como contenido de fichero: un
      // numero o un null alli revienta el sandbox antes de ejecutar el caso.
      if (typeOk('object', c.seed) && Object.values(c.seed).some((v) => typeof v !== 'string')) {
        errs.push('seed: los valores deben ser strings');
      }
      if (!ASSERTIONS.some((k) => c[k] !== undefined && typeOk(FIELDS[k], c[k]))) {
        errs.push('sin asercion de comportamiento (' + ASSERTIONS.join(', ') + ')');
      }
      if (c.stacks !== undefined) {
        if (!typeOk('string[]', c.stacks)) errs.push('stacks: se esperaba string[]');
        else {
          const bad = c.stacks.filter((s) => !STACKS.has(s));
          if (bad.length) errs.push('stacks: stack desconocido: ' + bad.join(','));
        }
      }
      for (const k of REGEX_FIELDS) {
        if (!typeOk('string', c[k])) continue;
        try {
          compile(c[k]);
        } catch (e) {
          errs.push(k + ': regex invalida (' + e.message + ')');
        }
      }
    }

    for (const m of errs) {
      fails++;
      console.log('FAIL  ' + id + '  ' + m);
    }
  });

  console.log('');
  console.log('eval-live-lint: ' + cases.length + ' casos, ' + seen.size + ' ids unicos, ' + fails + ' fallos');
  process.exit(fails > 0 ? 1 : 0);
}

main();
