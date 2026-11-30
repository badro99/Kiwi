#!/usr/bin/env node
/* Équipe : les toasts passent par le pack FR/EN/AR (assets/team/profile-ui.js
 * › STR), jamais par une phrase française écrite en dur. « Enregistrez
 * d'abord cet établissement » restait en français pour un patron anglophone ou
 * arabophone (note Fable du 30 nov. 2026). Tenu ici : aucun toast('…') à
 * chaîne littérale dans les fichiers de la page Équipe, et la clé du pack
 * existe dans les trois langues. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['assets/team.js', 'assets/team-hours.js',
  ...fs.readdirSync(path.join(ROOT, 'assets/team')).filter((f) => f.endsWith('.js')).map((f) => 'assets/team/' + f),
  ...fs.readdirSync(path.join(ROOT, 'assets/planning')).filter((f) => f.endsWith('.js')).map((f) => 'assets/planning/' + f)];
let checks = 0;
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const hits = src.match(/\btoast\(\s*(['"])(?:(?!\1)[^\\]|\\.)*[a-zàâçéèêëîïôûù](?:(?!\1)[^\\]|\\.)*\1/g) || [];
  assert.deepEqual(hits, [], `${f}: a toast with a hard-coded sentence`);
  checks++;
}
const ui = fs.readFileSync(path.join(ROOT, 'assets/team/profile-ui.js'), 'utf8');
assert.equal((ui.match(/tSaveVenue:/g) || []).length, 3, 'tSaveVenue exists in FR, EN and AR');
assert.match(ui, /toast\(t\(\)\.tSaveVenue/);
checks += 2;
console.log(`✓ team-toast-language · ${checks} checks (${files.length} files)`);
