#!/usr/bin/env node
/* Console opérateur · les actions privilégiées se lisent une instruction par ligne (r22, console#B2).
 * assets/admin-workspace.js tassait le chargement, la navigation, le dialogue de suivi (création,
 * mise à jour, clôture), les notes et tout le câblage des clics sur des lignes de 800 à 1 800
 * caractères : une modification d'un flux privilégié se relisait mal et se révisait mal. La partie
 * qui agit (de « var generation » à la fin du module) est maintenant écrite une instruction par
 * ligne. Ce banc tient la forme et le fond :
 *  1. aucune ligne de cette partie ne dépasse 160 caractères, le texte des chaînes mis à part
 *     (un libellé traduit reste d'un seul tenant) ;
 *  2. chaque appel au serveur (request('/…')) commence sa propre ligne ;
 *  3. une instruction par ligne.
 * Le passage en lignes a été vérifié jeton par jeton contre l'ancien fichier (flux identique, rien
 * d'autre n'a bougé) ; le comportement reste tenu par operator-workspace-test, console-*-test et
 * console-dossier-keyboard-browser-test.
 * ADMIN_WORKSPACE_SRC remplace assets/admin-workspace.js (preuve rouge avant). */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const file = process.env.ADMIN_WORKSPACE_SRC || new URL('../assets/admin-workspace.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8');
const lines = source.split('\n');
const start = lines.findIndex((l) => /^ {2}var generation ?= ?0;$/.test(l));
assert.ok(start > 0, 'the actions part starts at « var generation »');
const actions = lines.slice(start);

/* String contents blanked, so a long translated label does not count against the layout. */
const blank = (l) => l.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
const long = actions.map((l, i) => ({ at: start + i + 1, n: blank(l).length })).filter((x) => x.n > 160);
assert.deepEqual(long, [], 'every line of the operator actions stays under 160 characters (string text aside): ' + long.slice(0, 5).map((x) => x.at + ':' + x.n).join(', '));

const calls = actions.filter((l) => /\brequest\('\//.test(l));
assert.ok(calls.length >= 4, 'the actions call the server (tasks, notes, operators, workspace): ' + calls.length);
for (const l of calls) {
  assert.equal((l.match(/\brequest\('\//g) || []).length, 1, 'one server call per line: ' + l.trim().slice(0, 80));
  assert.match(blank(l), /^\s*(?:var \w+ = |return |)\(?(?:await )?request\('|^\s*(?:var|const|let) [\w, =]*?(?:await )?request\('/, 'a server call starts its line: ' + l.trim().slice(0, 80));
}

const multi = actions.filter((l) => { const b = blank(l).replace(/\/\*.*?\*\//g, ''); return /;\s*\S/.test(b.replace(/;\s*$/, '').replace(/for \(.*?\)/, '')); });
assert.deepEqual(multi.map((l) => l.trim().slice(0, 70)), [], 'one statement per line in the operator actions');
console.log('✓ admin-workspace-actions-layout-test · ' + actions.length + ' lines of operator actions, one statement each, none over 160 characters, ' + calls.length + ' server calls each on its own line');
