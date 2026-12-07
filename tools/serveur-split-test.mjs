/* serveur-split-test · l'app serveur, un propriétaire par fonction (rework, étape 3, 6 déc. 2026).
 *
 * Jusqu'à l'étape 2 ce banc reconstituait l'original scellé octet pour octet :
 * il protégeait le déplacement, mais figeait aussi l'ancienne forme du fichier
 * et ses doublons (la dernière définition gagnait). Les fichiers par sujet sont
 * maintenant la source, et ce banc tient les règles qui rendent ces scripts
 * classiques sûrs à modifier :
 *   · chaque fonction de premier niveau a un seul fichier propriétaire, dans
 *     l'app serveur comme face aux autres scripts de la page (un nom repris
 *     ailleurs écraserait l'autre sans un mot) ;
 *   · le noyau assets/serveur-app.js garde l'état, les écouteurs et le
 *     démarrage, aucune fonction ; les fichiers par sujet ne portent que des
 *     fonctions, aucun état ni effet au chargement ;
 *   · chaque paquet est exactement la suite de ses fichiers (après une
 *     modification : node tools/serveur-bundle.mjs) ;
 *   · la page charge les deux paquets puis le noyau, en scripts synchrones. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import serveurSource from './serveur-source.cjs';
const require = createRequire(import.meta.url);
const ts = require('../app/node_modules/typescript');
const read = (file) => fs.readFileSync(file, 'utf8');
const map = JSON.parse(read('tools/fixtures/serveur/split.json'));
const CORE = 'assets/serveur-app.js';
const parse = (file, text = read(file)) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

/* Les paquets et leurs fichiers. */
const bundles = Object.keys(map.bundles);
/* lang.js d'abord : le dictionnaire (assets/serveur-lang.js, hors parties) puis la place des fichiers par sujet
   qui ne tiennent plus dans app.js et service.js (au plafond de fonctions), sans balise de plus (7 déc. 2026). */
assert.deepEqual(bundles, ['assets/serveur/lang.js', 'assets/serveur/app.js', 'assets/serveur/service.js'], 'trois paquets, lang.js, app.js puis service.js'); checks++;
for (const [bundle, files] of Object.entries(map.bundles)) {
  ok(read(bundle) === files.map(read).join(''), bundle + ' : livré identique à ses fichiers ; le refaire : node tools/serveur-bundle.mjs');
}
const delivered = Object.values(map.bundles).flat();
assert.deepEqual(delivered.filter((f) => map.parts.includes(f)), map.parts, 'les parties, dans l\'ordre de chargement des paquets'); checks++;
ok(map.parts.every((f) => delivered.includes(f)), 'chaque partie est livrée par un paquet');

/* Le noyau : état, écouteurs, démarrage. Les parties : des fonctions seulement. */
const owners = new Map();
const own = (name, file) => { (owners.get(name) || owners.set(name, []).get(name)).push(file); };
const core = parse(CORE);
ok(!core.statements.some(ts.isFunctionDeclaration), 'le noyau ne déclare aucune fonction : elles vivent dans les fichiers par sujet');
for (const file of map.parts) {
  new vm.Script(read(file), { filename: file });
  const ast = parse(file);
  const stray = ast.statements.find((n) => !ts.isFunctionDeclaration(n));
  ok(!stray, file + ' : que des fonctions, aucun état ni effet au chargement' + (stray ? ' (ligne ' + (ast.getLineAndCharacterOfPosition(stray.getStart(ast)).line + 1) + ')' : ''));
  for (const n of ast.statements) own(n.name.text, file);
}
/* Un seul propriétaire par fonction dans l'app serveur. */
for (const [name, files] of owners) ok(files.length === 1, name + ' déclarée ' + files.length + ' fois (' + files.join(', ') + ') : la dernière gagnerait sans un mot');

/* Ni face aux autres scripts de la page : un nom de premier niveau repris par
   l'un d'eux remplacerait l'autre selon l'ordre de chargement. */
const html = read('kiwi-serveur.html');
const tags = html.match(/<script\b[^>]*\bsrc=[^>]*><\/script>/g);
const others = tags.map((t) => t.match(/src="([^"?]+)/)[1])
  .filter((f) => f.endsWith('.js') && !bundles.includes(f) && f !== CORE && fs.existsSync(f));
const declared = new Map();
for (const file of [...others, ...delivered.filter((f) => !map.parts.includes(f))]) {
  for (const n of parse(file).statements) {
    const names = ts.isFunctionDeclaration(n) && n.name ? [n.name.text]
      : ts.isVariableStatement(n) ? n.declarationList.declarations.filter((d) => ts.isIdentifier(d.name)).map((d) => d.name.text)
      : ts.isClassDeclaration(n) && n.name ? [n.name.text] : [];
    for (const name of names) declared.set(name, file);
  }
}
for (const name of owners.keys()) ok(!declared.has(name), name + ' : aussi déclarée par ' + declared.get(name));

/* Tout ensemble se lit comme un seul script : une redéclaration lexicale y serait une erreur. */
new vm.Script(serveurSource(), { filename: 'serveur-app (parties + noyau)' }); checks++;

/* La page : les trois paquets juste avant le noyau, synchrones. */
const stamps = JSON.parse(read('tools/asset-stamps.json'));
const at = tags.findIndex((tag) => tag.includes(CORE + '?'));
bundles.forEach((bundle, i) => ok(tags[at - bundles.length + i].match(/src="([^"]+)"/)[1] === bundle + '?v=' + stamps[bundle].v, bundle + ' chargé juste avant le noyau, dans l\'ordre'));
for (const tag of tags.slice(at - bundles.length, at + 1)) ok(!/\b(?:async|defer|type)\s*(?:=|>)/.test(tag), 'scripts classiques synchrones');
// 27, moins menu-promos.js chargé avec promo-rules.js par un module (vague I).
ok(tags.length === 27, 'nombre de scripts de la page serveur');
console.log(`✓ serveur-split-test : ${owners.size} fonctions, un propriétaire chacune, ${map.parts.length} fichiers, ${checks} contrôles`);
