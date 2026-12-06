/* L'app serveur telle qu'elle est livrée, pour les bancs (rework, étape 3).
 *
 * Depuis l'étape 3 il n'y a plus d'original à reconstituer : les fichiers par
 * sujet (tools/fixtures/serveur/split.json › parts) et le noyau
 * assets/serveur-app.js sont la source. La page les charge comme scripts
 * classiques, les parties d'abord (deux paquets), puis le noyau : leurs
 * fonctions sont globales et hissées, et chaque nom n'a qu'un propriétaire
 * (serveur-split-test). source() les met bout à bout dans cet ordre ; fileOf()
 * dit quel fichier déclare une fonction. */
const fs = require('node:fs');
const path = require('node:path');
const map = require('./fixtures/serveur/split.json');
const ts = require('../app/node_modules/typescript');
const CORE = 'assets/serveur-app.js';
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
/* Les fichiers de l'app, dans l'ordre où la page les exécute. */
function files() {
  return [...map.parts, CORE];
}
function source() {
  return files().map(read).join('\n');
}
/* Les fonctions de premier niveau d'un fichier : [nom, …]. */
const topLevel = new Map();
function functionsOf(file) {
  if (!topLevel.has(file)) {
    const ast = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    topLevel.set(file, ast.statements.filter(ts.isFunctionDeclaration).map(n => n.name.text));
  }
  return topLevel.get(file);
}
/* Le fichier qui déclare une fonction de premier niveau. */
function fileOf(name) {
  const found = files().filter(file => functionsOf(file).includes(name));
  if (found.length !== 1) throw new Error(name + ' : ' + (found.length ? 'déclarée dans ' + found.join(', ') : 'introuvable dans l\'app serveur'));
  return found[0];
}
/* Les déclarations de ces fonctions, chacune lue dans son fichier, prêtes à
   exécuter dans un bac à sable à côté d'un morceau du noyau. */
function functions(names) {
  return names.map(name => {
    const file = fileOf(name), text = read(file);
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const n = ast.statements.find(x => ts.isFunctionDeclaration(x) && x.name.text === name);
    return text.slice(n.getStart(ast), n.end);
  }).join('\n');
}
/* Un morceau du noyau, du repère de début (compris) au repère de fin (exclu). */
function core(start, end) {
  const text = read(CORE), a = text.indexOf(start), b = end ? text.indexOf(end, a + 1) : text.length;
  if (a < 0 || b < 0) throw new Error('repère introuvable dans ' + CORE + ' : ' + (a < 0 ? start : end));
  return text.slice(a, b);
}
/* Chaque paquet chargé par la page est exactement la suite de ses fichiers. */
function bundlesMatch() {
  return Object.entries(map.bundles).every(([bundle, list]) => read(bundle) === list.map(read).join(''));
}
module.exports = source;
module.exports.files = files;
module.exports.fileOf = fileOf;
module.exports.functionsOf = functionsOf;
module.exports.functions = functions;
module.exports.core = core;
module.exports.bundlesMatch = bundlesMatch;
