#!/usr/bin/env node
/* Le ménage des feuilles (css-dead-rules.mjs) ne retire que ce qu'aucun code ne peut produire.
 *
 * 23 déc. 2026 : la colonne choisie, les teintes Ultra et Ultimate et le ton « froid » de la console
 * étaient partis, et avec eux deux couleurs de la répartition des formules d'une salle de sport depuis
 * le 9 décembre : leurs classes s'écrivent avec un préfixe de deux signes ('c-' + colonne) que l'outil
 * ne regardait pas. Les noms sont assemblés ici pour que ce fichier ne serve pas de preuve à l'outil. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-css-dead-')), sheet = path.join(dir, 'a.css');
const name = (...parts) => parts.join('-');
const alive = [name('c', 'handover'), name('p', 'ultimate'), name('t', 'cold'), name('m', 'annuel')], dead = name('wvq', 'jamais', 'fait');
try {
  fs.writeFileSync(sheet, [...alive, dead].map((c) => `.${c} { color: red; }`).join('\n') + '\n');
  const said = execFileSync(process.execPath, ['tools/css-dead-rules.mjs', '--write', sheet], { cwd: root, encoding: 'utf8' }), left = fs.readFileSync(sheet, 'utf8');
  for (const c of alive) assert.ok(left.includes('.' + c + ' {'), c + ' est construite par le code : sa règle reste');
  assert.ok(!left.includes(dead), 'une classe que rien ne construit part');
  assert.match(said, /1 rules/);
  console.log('✓ css-dead-rules : quatre classes construites gardées, une classe morte retirée');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
