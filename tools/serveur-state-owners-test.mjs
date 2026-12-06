#!/usr/bin/env node
/* Qui écrit l'état partagé de l'app serveur (rework serveur, étape 5).
 *
 *   node tools/serveur-state-owners-test.mjs
 *   KIWI_UPDATE_SERVEUR_OWNERS=1 node tools/serveur-state-owners-test.mjs   (abaisser)
 *
 * Le noyau assets/serveur-app.js déclare l'état (let / const de premier niveau) ;
 * les fichiers par sujet (tools/fixtures/serveur/split.json › parts) le lisent et
 * l'écrivent par la portée lexicale partagée. Les juges de r22 (serveur#A0, #B1) :
 * paiement, édition des commandes et rendu du sondage restaient couplés malgré la
 * découpe, chacun écrivant les mêmes registres à la main.
 *
 * Ce banc lit chaque écriture (affectation, delete, ++/--, méthode qui modifie :
 * set, delete, clear, add, push, splice…) d'une variable du noyau, en écartant les
 * noms masqués par une déclaration locale, et tient deux choses :
 *   · chaque variable n'est écrite que par les fichiers que
 *     tools/fixtures/serveur/state-owners.json lui accorde. Un nouvel écrivain
 *     rougit ; un écrivain disparu se retire avec KIWI_UPDATE_SERVEUR_OWNERS=1,
 *     qui n'ajoute jamais personne ;
 *   · la visite d'une table a un propriétaire : sync.js (relecture, et
 *     svDropTableVisit, svStartTableVisit, svMoveTableVisit, svMergeTableVisit) ;
 *     ses lignes aussi : orders.js pour les gestes du serveur, sync.js pour la
 *     relecture (étape 6) ; l'état de chaque table sur le plan aussi : sync.js
 *     (svSetTable), session.js pour le plan lui-même ; son partage : payments.js
 *     (svForgetSplit) et sync.js (étape 7). Depuis l'étape 9 le banc lit aussi
 *     assets/serveur/payment-support.js, livré dans le paquet sans être déclaré. Les autres
 *     gestes passent par ces fonctions. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('../app/node_modules/typescript');

const BASE = 'tools/fixtures/serveur/state-owners.json';
const CORE = 'assets/serveur-app.js';
const read = (f) => fs.readFileSync(f, 'utf8');
const map = JSON.parse(read('tools/fixtures/serveur/split.json'));
const short = (f) => f.replace('assets/serveur/', '').replace('assets/', '');
const parse = (f) => ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

/* L'état : les let / const de premier niveau du noyau. */
const core = parse(CORE);
const state = new Set();
for (const s of core.statements) if (ts.isVariableStatement(s)) {
  for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) state.add(d.name.text);
}
ok(state.size > 100, `l'état du noyau se lit (${state.size} noms)`);

/* Un nom est-il masqué par une déclaration plus proche (paramètre, let/const/var,
   fonction, catch) ? Alors ce n'est pas l'état du noyau. */
const declares = (node, name) => {
  const bind = (b) => ts.isIdentifier(b) ? b.text === name
    : (ts.isObjectBindingPattern(b) || ts.isArrayBindingPattern(b)) && b.elements.some((e) => !ts.isOmittedExpression(e) && bind(e.name));
  if (ts.isFunctionLike(node)) return (node.parameters || []).some((p) => bind(p.name)) || (node.name && ts.isFunctionExpression(node) && node.name.text === name);
  if (ts.isCatchClause(node)) return !!node.variableDeclaration && bind(node.variableDeclaration.name);
  if (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node)) {
    const init = node.initializer; return !!init && ts.isVariableDeclarationList(init) && init.declarations.some((d) => bind(d.name));
  }
  if (ts.isBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node) || (ts.isSourceFile(node) && node !== core)) {
    return node.statements.some((s) => (ts.isVariableStatement(s) && s.declarationList.declarations.some((d) => bind(d.name)))
      || ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name && s.name.text === name));
  }
  return false;
};
const shadowed = (id) => { for (let n = id.parent; n; n = n.parent) if (declares(n, id.text)) return true; return false; };

const MUTATORS = new Set(['set', 'delete', 'clear', 'add', 'push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill']);
const isAssign = (k) => k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment;
/* L'identifiant `id` est-il écrit ? x = …, x++, delete x[k], x[k].p = …, x.set(…),
   x[k].push(…) : on suit la chaîne d'accès jusqu'au membre le plus extérieur.
   Une écriture par un alias (const t = tables[id]; t.status = …) est lue plus
   bas (aliasOf) comme une écriture de la variable d'origine (étape 7). */
const written = (id) => {
  let top = id;
  while ((ts.isPropertyAccessExpression(top.parent) || ts.isElementAccessExpression(top.parent)) && top.parent.expression === top) top = top.parent;
  const p = top.parent;
  if (ts.isBinaryExpression(p) && p.left === top && isAssign(p.operatorToken.kind)) return true;
  if ((ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p))
    && (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken)) return true;
  if (top !== id && ts.isDeleteExpression(p)) return true;
  if (top !== id && ts.isPropertyAccessExpression(top) && MUTATORS.has(top.name.text) && ts.isCallExpression(p) && p.expression === top) return true;
  return false;
};

const writers = new Map();   // nom → Set(fichiers)
const sites = new Map();     // "nom fichier" → première ligne
for (const file of [...map.parts, CORE]) {
  const sf = file === CORE ? core : parse(file);
  const visit = (n) => {
    if (ts.isIdentifier(n) && state.has(n.text) && written(n) && !shadowed(n)) note(n.text, n);
    /* L'alias d'un élément de l'état : const t = tables[id] (ou tables.T1). Chaque
       t.x = …, delete t.x, t.x++ ou t.list.push(…) de sa portée écrit `tables`. */
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      let base = n.initializer;
      while (ts.isElementAccessExpression(base) || ts.isPropertyAccessExpression(base)) base = base.expression;
      if (base !== n.initializer && ts.isIdentifier(base) && state.has(base.text) && !shadowed(base)) {
        const alias = n.name.text, scope = n.parent.parent.parent;
        const walk = (m) => {
          if (m !== scope && declares(m, alias)) return;
          if (ts.isIdentifier(m) && m.text === alias && m !== n.name && written(m)
            && (ts.isPropertyAccessExpression(m.parent) || ts.isElementAccessExpression(m.parent)) && m.parent.expression === m) note(base.text, m);
          ts.forEachChild(m, walk);
        };
        walk(scope);
      }
    }
    ts.forEachChild(n, visit);
  };
  const note = (name, at) => {
    const f = short(file);
    (writers.get(name) || writers.set(name, new Set()).get(name)).add(f);
    const key = name + ' ' + f;
    if (!sites.has(key)) sites.set(key, f + ':' + (sf.getLineAndCharacterOfPosition(at.getStart(sf)).line + 1));
  };
  visit(sf);
}
const now = Object.fromEntries([...writers].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, [...v].sort()]));

/* La visite d'une table : un propriétaire. */
const only = (name, allowed, why) => {
  const extra = (now[name] || []).filter((f) => !allowed.includes(f));
  ok(!extra.length, `${name} n'est écrite que par ${allowed.join(', ')} (${why})`
    + (extra.length ? ' ; aussi par ' + extra.map((f) => sites.get(name + ' ' + f)).join(', ') : ''));
};
only('serviceTableSessions', ['sync.js'], 'la visite de chaque table');
only('serviceVisitCredit', ['sync.js'], 'l\'acompte déjà payé sur la visite');
only('serviceTableSessionRevisions', ['sync.js', 'session.js'], 'session.js : tout effacer à la fin du service');
only('serviceCanonicalOrders', ['sync.js', 'payments.js'], 'payments.js : les commandes qu\'un encaissement vient de solder');
/* Les lignes d'une table (rework serveur, étape 6) : orders.js les pose, les ajoute, les oublie et les
   dit parties (svSetTableLines, svAddLine, svLinesSent, markDirty) ; sync.js pose ce que la caisse sait
   et fait vivre la visite. Le menu, la fiche de table, « Lancer » et la fin de service passent par eux. */
only('tableOrders', ['orders.js', 'sync.js'], 'les lignes de chaque table');
only('dirtyOrders', ['orders.js', 'sync.js'], 'les lignes qui attendent « Lancer »');
/* L'état de chaque table sur le plan (étape 7) : sync.js l'écrit (relecture et
   svSetTable pour les gestes du téléphone), session.js redessine le plan
   (zones, places, serveurs) en gardant l'état vivant. */
only('tables', ['session.js', 'sync.js'], 'l\'état de chaque table sur le plan');
/* Le partage d'une table : payments.js le pose et l'oublie (svForgetSplit, mémoire
   et stockage du téléphone), sync.js le fait suivre la visite (étape 7). */
only('tableSplits', ['payments.js', 'sync.js'], 'le partage de chaque table');
/* Le paiement en cours, ses références et la fidélité de la table : payments.js seul
   (session.js efface tout à la fin du service) ; le compte des tables réglées passe par
   svReleasePaidTable, la vitrine comprise (étape 9). */
only('employeePaymentsInFlight', ['payments.js'], 'un encaissement à la fois par table');
only('employeePaymentRefs', ['payments.js'], 'l\'identifiant stable de chaque paiement');
only('tableClients', ['payments.js', 'session.js'], 'le client fidélité d\'une table');
only('tablesPaid', ['payments.js', 'session.js', 'shift-report.js'], 'shift-report.js : relire le compte après un rechargement');
/* Le paiement n'écrit ni les lignes d'une table, ni sa visite : il passe par
   svReleasePaidTable, svDropReopenedBill, et de là par sync.js. */
for (const name of ['tableOrders', 'dirtyOrders', 'serviceTableSessions', 'serviceTableSessionRevisions', 'serviceVisitCredit']) {
  ok(!(now[name] || []).includes('payments.js'), `payments.js n'écrit pas ${name}` + ((now[name] || []).includes('payments.js') ? ' (' + sites.get(name + ' payments.js') + ')' : ''));
}

/* Le cliquet : aucun nouvel écrivain. */
const base = fs.existsSync(BASE) ? JSON.parse(read(BASE)) : null;
if (process.env.KIWI_UPDATE_SERVEUR_OWNERS === '1') {
  const next = {};
  for (const [name, files] of Object.entries(now)) {
    const allowed = base ? (base.writers[name] || []) : files;
    const added = files.filter((f) => !allowed.includes(f));
    assert.ok(!added.length, `${name} : nouvel écrivain ${added.join(', ')}, le cliquet n'en ajoute jamais`);
    next[name] = files;
  }
  fs.writeFileSync(BASE, JSON.stringify({
    note: 'Qui écrit chaque variable d\'état du noyau serveur (assets/serveur-app.js), par fichier. Tenu par tools/serveur-state-owners-test.mjs ; ne fait que descendre (KIWI_UPDATE_SERVEUR_OWNERS=1).',
    writers: next,
  }, null, 2) + '\n');
  console.log(`✓ ${BASE} réécrit`);
}
const pinned = JSON.parse(read(BASE)).writers;
const lower = [];
for (const [name, files] of Object.entries(now)) {
  const allowed = pinned[name] || [];
  const added = files.filter((f) => !allowed.includes(f));
  ok(!added.length, `${name} : écrite par ${added.map((f) => sites.get(name + ' ' + f)).join(', ')} sans y être autorisée `
    + `(${allowed.join(', ') || 'personne'}). Passez par une fonction du fichier qui la possède.`);
  if (allowed.some((f) => !files.includes(f))) lower.push(name);
}
for (const name of Object.keys(pinned)) if (!now[name]) lower.push(name);

const shared = Object.values(now).filter((f) => f.length > 1).length;
const edges = Object.values(now).reduce((s, f) => s + f.length, 0);
if (lower.length) console.log(`  ↓ moins d'écrivains pour ${lower.join(', ')} : KIWI_UPDATE_SERVEUR_OWNERS=1 abaisse le cliquet`);
console.log(`✓ serveur-state-owners-test : ${Object.keys(now).length} variables écrites, ${shared} par plus d'un fichier, ${edges} liens fichier → état, ${checks} contrôles`);
